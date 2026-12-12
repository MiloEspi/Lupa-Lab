"""Los indicadores para decidir (tablero de gestión): solo lectura. Las reglas viven en `indicadores.py`."""

from django.core.cache import cache
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from catalogo.models import Familia
from cuentas.permisos import Accion, LaboratorioScopedMixin, exigir

from . import indicadores

#: Recorren meses de historia: recalcular en cada clic no cambia la decisión y sí carga la base.
SEGUNDOS_EN_CACHE = 300
PARTES = indicadores.PARTES


def _proporcion():
    """De 0 a 1; vacío si no hay sobre qué medir."""
    return serializers.FloatField(allow_null=True)


def _numero():
    return serializers.FloatField(allow_null=True)


class FamiliaDelFiltroSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    nombre = serializers.CharField()


class TitularesSerializer(serializers.Serializer):
    ingresados = serializers.IntegerField()
    entregados = serializers.IntegerField()
    #: Días hábiles de que entra a que sale: la mitad de los casos, y 85 de cada 100.
    dias_mediana = _numero()
    dias_p85 = _numero()
    a_tiempo = _proporcion()
    #: Parte del tiempo en que alguien estaba trabajando la pieza.
    trabajando = _proporcion()
    reclamos = serializers.IntegerField()
    reclamos_parte = _proporcion()


class SemanaSerializer(serializers.Serializer):
    semana = serializers.DateField()
    entran = serializers.IntegerField()
    salen = serializers.IntegerField()
    dias_mediana = _numero()
    a_tiempo = _proporcion()
    con_detalle = _proporcion()


class ParteDelTiempoSerializer(serializers.Serializer):
    parte = serializers.ChoiceField(choices=PARTES)
    horas = serializers.FloatField()
    proporcion = serializers.FloatField()


class RepartoSerializer(serializers.Serializer):
    trabajos = serializers.IntegerField()
    dias = _numero()
    partes = ParteDelTiempoSerializer(many=True)


class EtapaMedidaSerializer(serializers.Serializer):
    nombre = serializers.CharField()
    rol = serializers.CharField()
    rol_nombre = serializers.CharField()
    terminadas = serializers.IntegerField()
    #: Las que se iniciaron con el botón: solo en esas se separa la fila del trabajo.
    medidas = serializers.IntegerField()
    fila_prom = _numero()
    trabajo_prom = _numero()
    #: Los mismos promedios en el período anterior, si hay con qué comparar.
    fila_antes = _numero()
    trabajo_antes = _numero()
    fila_p85 = _numero()
    fila_total = serializers.FloatField()
    parte_de_la_espera = serializers.FloatField()
    dias_previstos = _numero()
    dias_reales = _numero()
    fuera_de_plazo = _proporcion()
    en_fila = serializers.IntegerField()
    en_mano = serializers.IntegerField()
    personas = serializers.IntegerField()
    principal = serializers.CharField(allow_null=True)
    principal_parte = _proporcion()


class OcupacionSerializer(serializers.Serializer):
    rol = serializers.CharField()
    nombre = serializers.CharField()
    personas = serializers.IntegerField()
    horas_disponibles = serializers.IntegerField()
    horas_trabajadas = serializers.IntegerField()
    #: De esas, las que se estimaron porque nadie tocó "Iniciar".
    horas_estimadas = serializers.IntegerField()
    ocupacion = _proporcion()
    fila_total = serializers.IntegerField()


class PersonaCoberturaSerializer(serializers.Serializer):
    nombre = serializers.CharField()
    roles = serializers.ListField(child=serializers.CharField())
    hechas = serializers.ListField(child=serializers.IntegerField())


class CoberturaSerializer(serializers.Serializer):
    etapas = serializers.ListField(child=serializers.CharField())
    personas = PersonaCoberturaSerializer(many=True)


class GrupoSerializer(serializers.Serializer):
    entregados = serializers.IntegerField()
    dias_mediana = _numero()
    dias_p85 = _numero()
    dias_prometidos = _numero()
    a_tiempo = _proporcion()
    tarde = serializers.IntegerField()
    con_pedido = _proporcion()
    con_reclamo = _proporcion()


class TipoMedidoSerializer(GrupoSerializer):
    familia = serializers.UUIDField()
    nombre = serializers.CharField()
    color = serializers.CharField()
    mayor_espera = serializers.CharField(allow_null=True)
    plazos = serializers.ListField(child=serializers.FloatField())


class EntradaMedidaSerializer(GrupoSerializer):
    como = serializers.ChoiceField(choices=['escaneo', 'impresion'])


class OdontologoMedidoSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    nombre = serializers.CharField()
    casos = serializers.IntegerField()
    parte = _proporcion()
    dias_mediana = _numero()
    a_tiempo = _proporcion()
    con_pedido = _proporcion()
    con_cambio = _proporcion()
    reclamos = serializers.IntegerField()
    espera_horas = serializers.FloatField()


class OdontologosMedidosSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    cinco_primeros = _proporcion()
    filas = OdontologoMedidoSerializer(many=True)


class CantidadSerializer(serializers.Serializer):
    nombre = serializers.CharField()
    cantidad = serializers.IntegerField()


class CausaDeRetrasoSerializer(serializers.Serializer):
    parte = serializers.ChoiceField(choices=PARTES)
    nombre = serializers.CharField()
    casos = serializers.IntegerField()


class RetrasosSerializer(serializers.Serializer):
    tarde = serializers.IntegerField()
    entregados = serializers.IntegerField()
    causas = CausaDeRetrasoSerializer(many=True)


class ReclamosMedidosSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    rehechos = serializers.IntegerField()
    por_motivo = CantidadSerializer(many=True)


class FaltantesSerializer(serializers.Serializer):
    revisados = serializers.IntegerField()
    puntos = CantidadSerializer(many=True)


class ProblemasSerializer(serializers.Serializer):
    retrasos = RetrasosSerializer()
    reclamos = ReclamosMedidosSerializer()
    faltantes = FaltantesSerializer()
    cambios = CantidadSerializer(many=True)
    en_produccion = CantidadSerializer(many=True)
    rehechos = serializers.IntegerField()
    cancelados = serializers.IntegerField()


class TramoSerializer(serializers.Serializer):
    #: Horas de jornada desde que entró el caso.
    desde = serializers.FloatField()
    hasta = serializers.FloatField()
    parte = serializers.ChoiceField(choices=PARTES)


class EtapaDelEjemploSerializer(serializers.Serializer):
    nombre = serializers.CharField()
    quien = serializers.CharField(allow_null=True)
    fin = serializers.DateTimeField(allow_null=True)
    tramos = TramoSerializer(many=True)


class EjemploSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    item = serializers.CharField()
    profesional = serializers.CharField()
    ingreso = serializers.DateTimeField()
    entrega = serializers.DateTimeField()
    a_tiempo = serializers.BooleanField(allow_null=True)
    horas = serializers.FloatField()
    movimientos = serializers.IntegerField()
    bloqueos = TramoSerializer(many=True)
    etapas = EtapaDelEjemploSerializer(many=True)


class LecturaDeCambiosSerializer(serializers.Serializer):
    leidos = serializers.IntegerField()
    sin_leer = serializers.IntegerField()
    horas_hasta_leer = _numero()


class TrazabilidadSerializer(serializers.Serializer):
    movimientos = serializers.IntegerField()
    movimientos_por_caso = _numero()
    etapas = serializers.IntegerField()
    con_responsable = _proporcion()
    con_detalle = _proporcion()
    cambios = LecturaDeCambiosSerializer()
    archivos = serializers.IntegerField()
    ejemplo = EjemploSerializer(allow_null=True)


class IndicadoresSerializer(serializers.Serializer):
    periodo = serializers.ChoiceField(choices=list(indicadores.PERIODOS))
    familia = serializers.UUIDField(allow_null=True)
    desde = serializers.DateTimeField()
    calculado = serializers.DateTimeField()
    #: La historia la generó `simular_historia`: la pantalla lo tiene que decir.
    simulado = serializers.BooleanField()
    horas_por_dia = serializers.FloatField()
    familias = FamiliaDelFiltroSerializer(many=True)
    titulares = TitularesSerializer()
    previos = TitularesSerializer(allow_null=True)
    #: Qué parte de los casos salió en 1, 2, 3… días hábiles.
    plazos = serializers.ListField(child=serializers.FloatField())
    semanas = SemanaSerializer(many=True)
    reparto = RepartoSerializer()
    etapas = EtapaMedidaSerializer(many=True)
    roles = OcupacionSerializer(many=True)
    cobertura = CoberturaSerializer()
    tipos = TipoMedidoSerializer(many=True)
    entradas = EntradaMedidaSerializer(many=True)
    odontologos = OdontologosMedidosSerializer()
    problemas = ProblemasSerializer()
    trazabilidad = TrazabilidadSerializer()


class IndicadoresView(LaboratorioScopedMixin, APIView):
    @extend_schema(
        parameters=[
            OpenApiParameter('periodo', str, required=False, enum=list(indicadores.PERIODOS)),
            OpenApiParameter('familia', str, required=False, description='Solo los casos de este tipo de trabajo.'),
        ],
        responses=IndicadoresSerializer,
    )
    def get(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.VER_TABLERO, 'El tablero es de Supervisión.')
        periodo = serializers.ChoiceField(choices=list(indicadores.PERIODOS)).run_validation(
            request.query_params.get('periodo', '90')
        )
        familia = None
        if request.query_params.get('familia'):
            pk = serializers.UUIDField().run_validation(request.query_params['familia'])
            familia = self.get_scoped_object(request, Familia, pk=pk).pk
        # El laboratorio va en la clave: sin eso, uno vería los números de otro.
        clave = f'indicadores:{membresia.laboratorio_id}:{periodo}:{familia or ""}'
        datos = cache.get(clave)
        if datos is None:
            datos = IndicadoresSerializer(indicadores.indicadores(membresia.laboratorio, periodo, familia)).data
            cache.set(clave, datos, SEGUNDOS_EN_CACHE)
        return Response(datos)
