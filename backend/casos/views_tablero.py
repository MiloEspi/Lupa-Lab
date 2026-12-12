"""Vistas por rol (S14), despacho del día y perfil del odontólogo: solo lectura (más los
horarios de despacho, que son configuración). Las reglas viven en `tablero.py` y `perfil.py`."""

from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from auditoria.servicios import registrar
from cuentas.models import Rol
from cuentas.permisos import Accion, LaboratorioScopedMixin, exigir
from directorio.models import Profesional
from pizarron.views import NotaDelDiaSerializer

from . import perfil, plazos, tablero
from .views import FORMATO_HORA

PERIODOS = ['hoy', 'semana', 'mes']


class CompromisoMixin(serializers.Serializer):
    """La hora que dijo quien tiene la etapa (S14c): "lo termino a las 14"."""

    compromiso = serializers.DateTimeField(allow_null=True)
    compromiso_por = serializers.CharField(allow_null=True)
    #: Con esa hora no llega al vencimiento de la etapa.
    no_llega = serializers.BooleanField()


class CajaSerializer(CompromisoMixin):
    caso = serializers.UUIDField()
    trabajo = serializers.UUIDField()
    codigo = serializers.CharField()
    numero = serializers.IntegerField()
    item = serializers.CharField()
    material = serializers.CharField(allow_blank=True)
    pieza = serializers.CharField(allow_blank=True)
    #: Para tomarla desde Mis cajas (plan del día).
    orden = serializers.IntegerField()
    familia = serializers.CharField()
    #: Cada familia tiene su color (catálogo): la caja se pinta con él.
    color_familia = serializers.CharField()
    etapa = serializers.CharField()
    iniciada = serializers.BooleanField()
    fecha_prometida = serializers.DateField(allow_null=True)
    atrasado = serializers.BooleanField()
    #: Para cuándo tiene que estar esta etapa; vacío si el caso no tiene fecha.
    vence = serializers.DateTimeField(allow_null=True)
    #: La etapa pasó su vencimiento.
    demorada = serializers.BooleanField()
    #: Lo que frena la caja: un cambio sin leer, una pausa o la espera del odontólogo.
    bloqueo = serializers.ChoiceField(choices=['cambio', 'pausa', 'espera'], allow_null=True)
    #: Pasó la hora que dijo y la etapa sigue abierta: que la actualice.
    compromiso_vencido = serializers.BooleanField()
    #: Plan del día (S14f): quién la tomó y si soy yo.
    asignada_a = serializers.CharField(allow_null=True)
    es_mia = serializers.BooleanField()
    #: El odontólogo pidió esta pieza con prioridad (S14e): va primero.
    urgente = serializers.BooleanField()
    #: La prioridad que Supervisión le puso al odontólogo: desempata con el mismo vencimiento.
    prioridad_odontologo = serializers.ChoiceField(choices=Profesional.Prioridad.choices)


class EnCaminoSerializer(CompromisoMixin):
    caso = serializers.UUIDField()
    trabajo = serializers.UUIDField()
    codigo = serializers.CharField()
    item = serializers.CharField()
    pieza = serializers.CharField(allow_blank=True)
    #: Dónde está ahora y qué etapa (mía) le sigue.
    etapa = serializers.CharField()
    sigue = serializers.CharField()
    quien = serializers.CharField(allow_null=True)
    asignada_a = serializers.CharField(allow_null=True)
    vence = serializers.DateTimeField(allow_null=True)
    demorada = serializers.BooleanField()
    bloqueo = serializers.ChoiceField(choices=['cambio', 'pausa', 'espera'], allow_null=True)
    urgente = serializers.BooleanField()


class TerminadaSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    trabajo = serializers.UUIDField()
    codigo = serializers.CharField()
    item = serializers.CharField()
    pieza = serializers.CharField(allow_blank=True)
    etapa = serializers.CharField()
    fin = serializers.DateTimeField()


class MisCajasSerializer(serializers.Serializer):
    cajas = CajaSerializer(many=True)
    #: Lo que está en la etapa anterior a una de las mías: lo que me va a llegar.
    en_camino = EnCaminoSerializer(many=True)
    #: Lo que cerré hoy (S14d): para terminar el día sabiendo qué se hizo.
    terminadas_hoy = TerminadaSerializer(many=True)
    #: Lo que me dejaron anotado en el pizarrón de hoy, a mí o a mi rol.
    notas = NotaDelDiaSerializer(many=True)


class MisCajasView(LaboratorioScopedMixin, APIView):
    @extend_schema(responses=MisCajasSerializer)
    def get(self, request):
        membresia = self.get_membresia(request)
        return Response(
            MisCajasSerializer(
                {
                    'cajas': tablero.mis_cajas(membresia),
                    'en_camino': tablero.en_camino(membresia),
                    'terminadas_hoy': tablero.terminadas_hoy(membresia),
                    'notas': tablero.notas_para_mi(membresia),
                },
                context={'membresia': membresia},
            ).data
        )


class FilaDeCasoSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    etapa = serializers.CharField(allow_null=True)
    item = serializers.CharField()
    pieza = serializers.CharField(allow_blank=True)
    profesional = serializers.CharField()


class AtrasadoSerializer(FilaDeCasoSerializer):
    dias = serializers.IntegerField()


class AtrasadosSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    en_produccion = serializers.IntegerField()
    en_espera = serializers.IntegerField()
    pausados = serializers.IntegerField()
    casos = AtrasadoSerializer(many=True)


class CambioSinLeerSerializer(FilaDeCasoSerializer):
    falta = serializers.ListField(child=serializers.ChoiceField(choices=Rol.choices))
    horas = serializers.IntegerField()
    cambios = serializers.ListField(child=serializers.JSONField())


class CambiosSinLeerSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    casos = CambioSinLeerSerializer(many=True)


class DemoradaSerializer(FilaDeCasoSerializer):
    rol = serializers.ChoiceField(choices=Rol.choices)
    quien = serializers.CharField(allow_null=True)
    vence = serializers.DateTimeField()
    #: Horas desde que venció.
    horas = serializers.IntegerField()
    fecha_prometida = serializers.DateField(allow_null=True)
    hora_despacho = serializers.CharField(allow_null=True)
    bloqueo = serializers.ChoiceField(choices=['cambio', 'pausa', 'espera'], allow_null=True)
    #: Si quien la tiene dijo para cuándo la termina (S14c).
    compromiso = serializers.DateTimeField(allow_null=True)
    compromiso_por = serializers.CharField(allow_null=True)
    urgente = serializers.BooleanField()


class DemoradasSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    #: Etapas en curso que vencen hoy y todavía están a tiempo.
    vencen_hoy = serializers.IntegerField()
    casos = DemoradaSerializer(many=True)


class EntregasSerializer(serializers.Serializer):
    prometidos = serializers.IntegerField()
    entregados = serializers.IntegerField()


class FamiliaDelDiaSerializer(serializers.Serializer):
    nombre = serializers.CharField()
    color = serializers.CharField()
    trabajos = serializers.IntegerField()


class DiaSerializer(serializers.Serializer):
    fecha = serializers.DateField()
    trabajos = serializers.IntegerField()
    entregados = serializers.IntegerField()
    #: De qué tipo de trabajo es cada uno; suman `trabajos`.
    familias = FamiliaDelDiaSerializer(many=True)
    hoy = serializers.BooleanField()
    futuro = serializers.BooleanField()
    habil = serializers.BooleanField()


class EtapaDelTableroSerializer(serializers.Serializer):
    nombre = serializers.CharField()
    casos = serializers.IntegerField()
    #: Demora promedio en la etapa, en horas. Vacío si no hay con qué calcularla.
    horas = serializers.FloatField(allow_null=True)
    #: "Esperando odontólogo": no es una etapa de la ruta, es una marca del caso.
    espera = serializers.BooleanField()
    #: El área que la hace. Vacío en "Esperando odontólogo" y "Listos para entregar".
    rol = serializers.ChoiceField(choices=Rol.choices, allow_null=True)


class RolDelTableroSerializer(serializers.Serializer):
    rol = serializers.CharField()
    nombre = serializers.CharField()
    personas = serializers.IntegerField()
    en_fila = serializers.IntegerField()
    en_mano = serializers.IntegerField()


class PersonaDelTableroSerializer(serializers.Serializer):
    nombre = serializers.CharField()
    roles = serializers.ListField(child=serializers.CharField())
    en_mano = serializers.IntegerField()


class ParaAtenderSerializer(serializers.Serializer):
    tipo = serializers.ChoiceField(
        choices=['urgente', 'sin_leer', 'demorada', 'no_llega', 'atrasado', 'espera', 'problema']
    )
    motivos = serializers.ListField(child=serializers.CharField())
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    detalle = serializers.CharField()
    dias = serializers.IntegerField(required=False)
    horas = serializers.IntegerField(required=False)


class EntregasATiempoSerializer(serializers.Serializer):
    a_tiempo = serializers.IntegerField()
    entregados = serializers.IntegerField()


class PilotoSerializer(serializers.Serializer):
    casos = serializers.IntegerField()
    segundos_carga = serializers.IntegerField(allow_null=True)
    cambios_perdidos = serializers.IntegerField(allow_null=True)
    entregas_a_tiempo = EntregasATiempoSerializer()


class TableroSerializer(serializers.Serializer):
    periodo = serializers.ChoiceField(choices=PERIODOS)
    hoy = serializers.DateField()
    capacidad = serializers.IntegerField()
    en_curso = serializers.IntegerField()
    entregas = EntregasSerializer()
    atrasados = AtrasadosSerializer()
    cambios_sin_leer = CambiosSinLeerSerializer()
    demoradas = DemoradasSerializer()
    dias = DiaSerializer(many=True)
    etapas = EtapaDelTableroSerializer(many=True)
    roles = RolDelTableroSerializer(many=True)
    gente = PersonaDelTableroSerializer(many=True)
    para_atender = ParaAtenderSerializer(many=True)
    piloto = PilotoSerializer()


class TableroView(LaboratorioScopedMixin, APIView):
    @extend_schema(
        parameters=[OpenApiParameter('periodo', str, required=False, enum=PERIODOS)],
        responses=TableroSerializer,
    )
    def get(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.VER_TABLERO, 'El tablero es de Supervisión.')
        periodo = serializers.ChoiceField(choices=PERIODOS).run_validation(request.query_params.get('periodo', 'hoy'))
        return Response(TableroSerializer(tablero.tablero(membresia.laboratorio, periodo)).data)


# --- Despacho del día ----------------------------------------------------------------------------


class FilaDeDespachoSerializer(CompromisoMixin):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    profesional = serializers.CharField()
    cliente = serializers.CharField()
    item = serializers.CharField(allow_blank=True)
    pieza = serializers.CharField(allow_blank=True)
    trabajos = serializers.IntegerField()
    estado = serializers.ChoiceField(choices=['listo', 'falta', 'despachado'])
    #: De lo que falta: dónde está, de qué rol, quién la tomó y para cuándo vence.
    etapa = serializers.CharField(allow_null=True)
    rol = serializers.CharField(allow_null=True)
    quien = serializers.CharField(allow_null=True)
    vence = serializers.DateTimeField(allow_null=True)
    demorada = serializers.BooleanField()
    bloqueo = serializers.ChoiceField(choices=['cambio', 'pausa', 'espera'], allow_null=True)
    urgente = serializers.BooleanField()
    prioridad_odontologo = serializers.ChoiceField(choices=Profesional.Prioridad.choices)


class HorarioDeDespachoSerializer(serializers.Serializer):
    #: "09:00"; vacío es "sin horario".
    hora = serializers.CharField(allow_null=True)
    casos = FilaDeDespachoSerializer(many=True)
    listos = serializers.IntegerField()
    faltan = serializers.IntegerField()
    despachados = serializers.IntegerField()


class DespachoDelDiaSerializer(serializers.Serializer):
    fecha = serializers.DateField()
    horarios = HorarioDeDespachoSerializer(many=True)


class DespachoDelDiaView(LaboratorioScopedMixin, APIView):
    @extend_schema(
        parameters=[OpenApiParameter('fecha', str, required=False, description='AAAA-MM-DD; sin fecha, hoy')],
        responses=DespachoDelDiaSerializer,
    )
    def get(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.VER_DESPACHO, 'El despacho lo arma Recepción.')
        texto = request.query_params.get('fecha')
        fecha = serializers.DateField().run_validation(texto) if texto else timezone.localdate()
        return Response(DespachoDelDiaSerializer(tablero.despacho(membresia.laboratorio, fecha)).data)


class UrgenteDeHoySerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    item = serializers.CharField(allow_blank=True)
    pieza = serializers.CharField(allow_blank=True)
    profesional = serializers.CharField()
    #: Dónde está ahora y quién la tomó.
    etapa = serializers.CharField(allow_null=True)
    quien = serializers.CharField(allow_null=True)
    fecha_prometida = serializers.DateField(allow_null=True)
    hora_despacho = serializers.CharField(allow_null=True)
    bloqueo = serializers.ChoiceField(choices=['cambio', 'pausa', 'espera'], allow_null=True)
    motivo = serializers.CharField(allow_blank=True)
    con_recargo = serializers.BooleanField()
    desde = serializers.DateTimeField()
    por = serializers.CharField(allow_null=True)


class HoySerializer(serializers.Serializer):
    fecha = serializers.DateField()
    despachos = HorarioDeDespachoSerializer(many=True)
    notas = NotaDelDiaSerializer(many=True)
    demoradas = DemoradasSerializer()
    #: Los urgentes de ahora, el último primero: la tele los muestra fijos arriba.
    urgentes = UrgenteDeHoySerializer(many=True)


class HoyView(LaboratorioScopedMixin, APIView):
    """La pantalla "Hoy": despachos, pizarrón y piezas demoradas. La mira todo el equipo y la tele del
    taller (la cuenta de rol "pantalla", que no puede abrir ninguna otra vista)."""

    permite_pantalla = True

    @extend_schema(
        parameters=[OpenApiParameter('fecha', str, required=False, description='AAAA-MM-DD; sin fecha, hoy')],
        responses=HoySerializer,
    )
    def get(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.VER_HOY, 'Esta pantalla es del equipo.')
        texto = request.query_params.get('fecha')
        fecha = serializers.DateField().run_validation(texto) if texto else timezone.localdate()
        return Response(HoySerializer(tablero.hoy(membresia.laboratorio, fecha), context={'membresia': membresia}).data)


# --- Prioridades (S14e) ---------------------------------------------------------------------------

GRUPOS_DE_PRIORIDAD = ['urgente', 'sin_leer', 'demorada', 'no_llega', 'atrasado', 'esperando']


class FilaDePrioridadSerializer(CompromisoMixin):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    item = serializers.CharField(allow_blank=True)
    familia = serializers.CharField(allow_blank=True)
    color_familia = serializers.CharField(allow_blank=True)
    pieza = serializers.CharField(allow_blank=True)
    profesional = serializers.CharField()
    #: Dónde está (la etapa que explica el motivo), de qué rol y quién la tomó.
    etapa = serializers.CharField(allow_null=True)
    rol = serializers.CharField(allow_null=True)
    quien = serializers.CharField(allow_null=True)
    vence = serializers.DateTimeField(allow_null=True)
    fecha_prometida = serializers.DateField(allow_null=True)
    hora_despacho = serializers.CharField(allow_null=True)
    bloqueo = serializers.ChoiceField(choices=['cambio', 'pausa', 'espera'], allow_null=True)
    urgente = serializers.BooleanField()
    urgente_motivo = serializers.CharField(allow_blank=True)
    urgente_con_recargo = serializers.BooleanField()
    prioridad_odontologo = serializers.ChoiceField(choices=Profesional.Prioridad.choices)
    #: El motivo más fuerte (donde se ubica) y todos los que tiene.
    grupo = serializers.ChoiceField(choices=GRUPOS_DE_PRIORIDAD)
    motivos = serializers.ListField(child=serializers.ChoiceField(choices=GRUPOS_DE_PRIORIDAD))
    #: La etapa es de uno de los roles de quien mira: dentro de un mismo grupo va primero.
    le_toca = serializers.BooleanField()


class TotalesDePrioridadSerializer(serializers.Serializer):
    urgente = serializers.IntegerField()
    sin_leer = serializers.IntegerField()
    demorada = serializers.IntegerField()
    no_llega = serializers.IntegerField()
    atrasado = serializers.IntegerField()
    esperando = serializers.IntegerField()


class PrioridadesSerializer(serializers.Serializer):
    hoy = serializers.DateField()
    casos = FilaDePrioridadSerializer(many=True)
    totales = TotalesDePrioridadSerializer()


class PrioridadesView(LaboratorioScopedMixin, APIView):
    """La cola de "qué hago primero" para todo el equipo (S14e). Solo lectura."""

    @extend_schema(responses=PrioridadesSerializer)
    def get(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.VER_PRIORIDADES, 'Las prioridades son del equipo.')
        return Response(PrioridadesSerializer(tablero.prioridades(membresia)).data)


class HorariosSerializer(serializers.Serializer):
    horarios = serializers.ListField(child=serializers.TimeField(format=FORMATO_HORA), max_length=12)
    inicio_de_jornada = serializers.TimeField(format=FORMATO_HORA, required=False)
    fin_de_jornada = serializers.TimeField(format=FORMATO_HORA, required=False)
    #: Días que no se trabaja además de sábados y domingos (S14c).
    feriados = serializers.ListField(child=serializers.DateField(), max_length=60, required=False)

    def validate_horarios(self, horarios):
        # Ordenados y sin repetir: así se muestran en el alta y en el despacho.
        return sorted(set(horarios))

    def validate_feriados(self, feriados):
        return sorted(set(feriados))


class HorariosView(LaboratorioScopedMixin, APIView):
    """Los horarios de despacho y los feriados del laboratorio. Los lee todo el equipo (el alta
    los ofrece); los cambia Administración. Cambiar los horarios no toca los casos ya prometidos;
    cambiar los feriados recalcula los vencimientos de los casos abiertos."""

    def _datos(self, laboratorio):
        return HorariosSerializer(
            {
                'horarios': laboratorio.horarios_despacho,
                'inicio_de_jornada': laboratorio.inicio_de_jornada,
                'fin_de_jornada': laboratorio.fin_de_jornada,
                'feriados': laboratorio.feriados,
            }
        ).data

    @extend_schema(responses=HorariosSerializer)
    def get(self, request):
        return Response(self._datos(self.get_laboratorio(request)))

    @extend_schema(request=HorariosSerializer, responses=HorariosSerializer)
    def put(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.CONFIGURAR_LABORATORIO, 'Los horarios los cambia Administración.')
        datos = HorariosSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        laboratorio = membresia.laboratorio
        antes = self._datos(laboratorio)
        laboratorio.horarios_despacho = datos.validated_data['horarios']
        for campo in ('inicio_de_jornada', 'fin_de_jornada'):
            if campo in datos.validated_data:
                setattr(laboratorio, campo, datos.validated_data[campo])
        if laboratorio.inicio_de_jornada >= laboratorio.fin_de_jornada:
            raise serializers.ValidationError({'inicio_de_jornada': ['La jornada tiene que abrir antes de cerrar.']})
        feriados_cambiaron = 'feriados' in datos.validated_data and datos.validated_data['feriados'] != sorted(
            laboratorio.feriados
        )
        if feriados_cambiaron:
            laboratorio.feriados = datos.validated_data['feriados']
        laboratorio.save(update_fields=['horarios_despacho', 'inicio_de_jornada', 'fin_de_jornada', 'feriados'])
        if feriados_cambiaron:
            plazos.recalcular_laboratorio(laboratorio)
        despues = self._datos(laboratorio)
        registrar(request, 'horarios_cambiados', laboratorio, antes=antes, despues=despues)
        return Response(despues)


# --- Perfil del odontólogo -----------------------------------------------------------------------


class ProfesionalDelPerfilSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    nombre = serializers.CharField()
    matricula = serializers.CharField(allow_blank=True)


class CuentasDelPerfilSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    abiertos = serializers.IntegerField()
    entregados = serializers.IntegerField()
    cancelados = serializers.IntegerField()


class CambiosDelPerfilSerializer(serializers.Serializer):
    #: Casos con al menos un cambio de ficha, y cuántos cambios en total.
    casos = serializers.IntegerField()
    total = serializers.IntegerField()


class TipoDelPerfilSerializer(serializers.Serializer):
    item = serializers.CharField()
    familia = serializers.CharField()
    color = serializers.CharField()
    trabajos = serializers.IntegerField()


class MesDelPerfilSerializer(serializers.Serializer):
    mes = serializers.CharField(help_text='AAAA-MM')
    casos = serializers.IntegerField()


class CanceladoDelPerfilSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    fecha_ingreso = serializers.DateField()
    motivo = serializers.CharField(allow_blank=True)


class RecienteDelPerfilSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    fecha_ingreso = serializers.DateField()
    item = serializers.CharField(allow_blank=True)
    estado = serializers.CharField()
    etapa = serializers.CharField(allow_null=True)


class PrioridadDelPerfilSerializer(serializers.Serializer):
    nivel = serializers.ChoiceField(choices=Profesional.Prioridad.choices)
    motivo = serializers.CharField(allow_blank=True)
    por = serializers.CharField(allow_null=True)
    desde = serializers.DateTimeField(allow_null=True)


class NotaInternaDelPerfilSerializer(serializers.Serializer):
    texto = serializers.CharField(allow_blank=True)
    por = serializers.CharField(allow_null=True)
    en = serializers.DateTimeField(allow_null=True)


class MotivoDeReclamoSerializer(serializers.Serializer):
    motivo = serializers.CharField()
    cantidad = serializers.IntegerField()


class ReclamoDelPerfilSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    fecha = serializers.DateTimeField()
    motivo = serializers.CharField()
    detalle = serializers.CharField(allow_blank=True)
    rehecho = serializers.CharField(allow_null=True, help_text='Código del caso que lo rehace')


class ReclamosDelPerfilSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    #: Cuántos reclamos abrieron un caso nuevo para rehacer la pieza.
    rehechos = serializers.IntegerField()
    por_motivo = MotivoDeReclamoSerializer(many=True)
    recientes = ReclamoDelPerfilSerializer(many=True)


class PerfilSerializer(serializers.Serializer):
    profesional = ProfesionalDelPerfilSerializer()
    #: Lo interno (S14e): la prioridad que puso Supervisión y la nota del equipo.
    prioridad = PrioridadDelPerfilSerializer()
    nota_interna = NotaInternaDelPerfilSerializer()
    casos = CuentasDelPerfilSerializer()
    primer_pedido = serializers.DateField(allow_null=True)
    ultimo_pedido = serializers.DateField(allow_null=True)
    entregas_a_tiempo = EntregasATiempoSerializer()
    cambios = CambiosDelPerfilSerializer()
    #: Cambios confirmados con "rehacer desde una etapa anterior".
    rehechos = serializers.IntegerField()
    #: Veces que Revisión técnica le tuvo que pedir algo.
    pedidos_de_revision = serializers.IntegerField()
    por_tipo = TipoDelPerfilSerializer(many=True)
    por_mes = MesDelPerfilSerializer(many=True)
    cancelados = CanceladoDelPerfilSerializer(many=True)
    recientes = RecienteDelPerfilSerializer(many=True)
    #: Todavía sin datos (vienen del ERP): siempre vacío, nunca cero.
    facturado = serializers.FloatField(allow_null=True)
    impagos = serializers.IntegerField(allow_null=True)
    #: Reclamos después de entregar (S14e): dato de producción, no del ERP.
    reclamos = ReclamosDelPerfilSerializer()


class PerfilView(LaboratorioScopedMixin, APIView):
    @extend_schema(responses=PerfilSerializer)
    def get(self, request, pk):
        exigir(self.get_membresia(request), Accion.VER_PERFILES)
        profesional = self.get_scoped_object(request, Profesional, pk=pk)
        return Response(PerfilSerializer(perfil.perfil(profesional)).data)
