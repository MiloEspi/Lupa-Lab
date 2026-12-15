"""API del plan del día (S14f): tomar y soltar una etapa, y los planes del equipo."""

from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from cuentas.models import Membresia
from cuentas.permisos import Accion, LaboratorioScopedMixin, exigir

from . import plan, vistazo
from .models import Caso, EtapaTrabajo
from .views import CasoSerializer, get_caso
from .views_tablero import CajaSerializer


class TomarSerializer(serializers.Serializer):
    para = serializers.DateTimeField(help_text='Para cuándo la tiene lista ("lista para").')
    membresia = serializers.PrimaryKeyRelatedField(
        queryset=Membresia.objects.none(),
        required=False,
        allow_null=True,
        default=None,
        help_text='Solo Supervisión: a quién se la asigna. Vacío: la toma quien la pide.',
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        laboratorio = self.context.get('laboratorio')
        if laboratorio is not None:  # el generador del esquema lo arma sin contexto
            self.fields['membresia'].queryset = Membresia.objects.filter(laboratorio=laboratorio).select_related(
                'usuario'
            )


def _etapa(vista, request, pk, trabajo, orden):
    caso = vista.get_scoped_object(request, Caso, pk=pk)
    return get_object_or_404(
        EtapaTrabajo.objects.select_related('trabajo', 'asignada_a__usuario'),
        trabajo__caso=caso,
        trabajo_id=trabajo,
        orden=orden,
    )


class TomarView(LaboratorioScopedMixin, APIView):
    """Tomar una etapa para el plan del día, o (Supervisión) asignársela a alguien."""

    @extend_schema(request=TomarSerializer, responses=CasoSerializer)
    def post(self, request, pk, trabajo, orden):
        etapa = _etapa(self, request, pk, trabajo, orden)
        datos = TomarSerializer(data=request.data, context={'laboratorio': self.get_laboratorio(request)})
        datos.is_valid(raise_exception=True)
        plan.tomar(request, etapa, **datos.validated_data)
        return Response(CasoSerializer(get_caso(self, request, pk)).data)


class SoltarView(LaboratorioScopedMixin, APIView):
    @extend_schema(request=None, responses=CasoSerializer)
    def post(self, request, pk, trabajo, orden):
        plan.soltar(request, _etapa(self, request, pk, trabajo, orden))
        return Response(CasoSerializer(get_caso(self, request, pk)).data)


class ColaboradorSerializer(serializers.Serializer):
    membresia = serializers.PrimaryKeyRelatedField(queryset=Membresia.objects.none(), help_text='A quién se suma.')

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        laboratorio = self.context.get('laboratorio')
        if laboratorio is not None:
            equipo = Membresia.objects.filter(laboratorio=laboratorio).select_related('usuario')
            self.fields['membresia'].queryset = equipo


class ColaboradoresView(LaboratorioScopedMixin, APIView):
    """Sumar a alguien que hace la etapa junto con quien la tiene."""

    @extend_schema(request=ColaboradorSerializer, responses=CasoSerializer)
    def post(self, request, pk, trabajo, orden):
        etapa = _etapa(self, request, pk, trabajo, orden)
        datos = ColaboradorSerializer(data=request.data, context={'laboratorio': self.get_laboratorio(request)})
        datos.is_valid(raise_exception=True)
        plan.sumar_colaborador(request, etapa, datos.validated_data['membresia'])
        return Response(CasoSerializer(get_caso(self, request, pk)).data)


class ColaboradorView(LaboratorioScopedMixin, APIView):
    """Sacar a un colaborador (o salirse)."""

    @extend_schema(request=None, responses=CasoSerializer)
    def delete(self, request, pk, trabajo, orden, membresia):
        etapa = _etapa(self, request, pk, trabajo, orden)
        quien = self.get_scoped_object(request, Membresia, pk=membresia)
        plan.sacar_colaborador(request, etapa, quien)
        return Response(CasoSerializer(get_caso(self, request, pk)).data)


# --- Planes del equipo ----------------------------------------------------------------------


class ItemDePlanSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    trabajo = serializers.UUIDField()
    orden = serializers.IntegerField()
    codigo = serializers.CharField()
    item = serializers.CharField()
    familia = serializers.CharField()
    color_familia = serializers.CharField()
    pieza = serializers.CharField(allow_blank=True)
    etapa = serializers.CharField()
    #: En qué etapa está hoy el trabajo y quién la tiene (la de arriba es la que le toca a la persona).
    esta_en = serializers.CharField(allow_null=True)
    esta_con = serializers.CharField(allow_null=True)
    estado = serializers.ChoiceField(choices=EtapaTrabajo.Estado.choices)
    #: Para cuándo la tiene lista; vacío si la empezó sin decir hora.
    para = serializers.DateTimeField(allow_null=True)
    iniciada = serializers.BooleanField()
    hecha = serializers.DateTimeField(allow_null=True)
    vence = serializers.DateTimeField(allow_null=True)
    no_llega = serializers.BooleanField()
    urgente = serializers.BooleanField()
    #: Solo para Supervisión; para el resto, siempre vacío.
    cumplimiento = serializers.ChoiceField(choices=['a_tiempo', 'tarde', 'no_llego'], allow_null=True)


class CumplimientoSerializer(serializers.Serializer):
    a_tiempo = serializers.IntegerField()
    tarde = serializers.IntegerField()
    no_llego = serializers.IntegerField()


class PlanDePersonaSerializer(serializers.Serializer):
    membresia = serializers.UUIDField()
    nombre = serializers.CharField()
    roles = serializers.ListField(child=serializers.CharField())
    es_quien_mira = serializers.BooleanField()
    items = ItemDePlanSerializer(many=True)
    cumplimiento = CumplimientoSerializer(allow_null=True)


class PlanesSerializer(serializers.Serializer):
    #: Hasta cuándo llega el plan (fin de jornada del último día).
    hasta = serializers.DateTimeField()
    con_cumplimiento = serializers.BooleanField()
    personas = PlanDePersonaSerializer(many=True)


class PlanesView(LaboratorioScopedMixin, APIView):
    """Los planes de todo el equipo: hoy y el próximo día hábil."""

    @extend_schema(responses=PlanesSerializer)
    def get(self, request):
        exigir(request.membresia, Accion.VER_PLANES, 'Tu rol no ve los planes del equipo.')
        datos = plan.planes(self.get_laboratorio(request), request.membresia)
        return Response(PlanesSerializer(datos).data)


class ProximaSerializer(serializers.Serializer):
    """Una etapa de mi rol que todavía no empezó: la que llega dentro del plan o la que está lejos."""

    caso = serializers.UUIDField()
    trabajo = serializers.UUIDField()
    orden = serializers.IntegerField()
    codigo = serializers.CharField()
    item = serializers.CharField()
    familia = serializers.CharField()
    color_familia = serializers.CharField()
    pieza = serializers.CharField(allow_blank=True)
    etapa = serializers.CharField()
    vence = serializers.DateTimeField(allow_null=True)
    urgente = serializers.BooleanField()
    #: Lo que llega: desde qué hora (lo que dijo quien tiene la anterior), qué etapa y quién.
    desde = serializers.DateTimeField(allow_null=True)
    anterior = serializers.CharField(allow_null=True)
    de = serializers.CharField(allow_null=True)
    #: Lo lejano: en qué etapa está el trabajo ahora.
    esta_en = serializers.CharField(allow_null=True)


class ParaTomarSerializer(serializers.Serializer):
    hasta = serializers.DateTimeField()
    ya = CajaSerializer(many=True)
    llega = ProximaSerializer(many=True)
    lejos = ProximaSerializer(many=True)


class ParaTomarView(LaboratorioScopedMixin, APIView):
    """Lo que puedo sumar a mi día, en Mis cajas: lo que ya está en mi rol, lo que llega dentro del
    plan y, para verlo venir, lo que está más lejos."""

    @extend_schema(responses=ParaTomarSerializer)
    def get(self, request):
        exigir(request.membresia, Accion.PLANIFICAR_DIA, 'Tu rol no planifica etapas.')
        return Response(ParaTomarSerializer(plan.para_tomar(request.membresia)).data)


class EtapaDeVistazoSerializer(serializers.Serializer):
    nombre = serializers.CharField()
    estado = serializers.CharField()
    quien = serializers.CharField(allow_null=True)
    compromiso = serializers.DateTimeField(allow_null=True)


class TrabajoDeVistazoSerializer(serializers.Serializer):
    familia = serializers.CharField()
    color_familia = serializers.CharField()
    item = serializers.CharField()
    material = serializers.CharField(allow_blank=True)
    color = serializers.CharField(allow_blank=True)
    piezas = serializers.ListField(child=serializers.CharField())
    etapas = EtapaDeVistazoSerializer(many=True)


class UltimoMensajeSerializer(serializers.Serializer):
    texto = serializers.CharField()
    autor = serializers.CharField(allow_null=True)
    creado = serializers.DateTimeField()


class VistazoSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    paciente = serializers.CharField(allow_blank=True)
    odontologo = serializers.CharField()
    prioridad_odontologo = serializers.CharField()
    clinica = serializers.CharField()
    fecha_prometida = serializers.DateField(allow_null=True)
    hora_despacho = serializers.TimeField(allow_null=True)
    urgente = serializers.BooleanField()
    observaciones = serializers.CharField(allow_blank=True)
    #: Cuántas veces cambió la ficha el odontólogo.
    cambios = serializers.IntegerField()
    llega_impresion = serializers.BooleanField()
    tiene_escaneo = serializers.BooleanField()
    #: La última foto del caso, para reconocerlo de un vistazo.
    foto = serializers.CharField(allow_null=True)
    ultimo_mensaje = UltimoMensajeSerializer(allow_null=True)
    trabajos = TrabajoDeVistazoSerializer(many=True)


class VistazoView(LaboratorioScopedMixin, APIView):
    """Lo que se ve al pasar el mouse por una caja: para reconocer el trabajo y decidir si tomarlo."""

    @extend_schema(responses=VistazoSerializer)
    def get(self, request, pk):
        caso = self.get_scoped_object(request, Caso, pk=pk)
        return Response(VistazoSerializer(vistazo.vistazo(caso)).data)
