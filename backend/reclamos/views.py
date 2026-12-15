from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from auditoria.servicios import registrar
from casos.models import Caso
from cuentas.permisos import Accion, LaboratorioScopedMixin, exigir, puede

from . import servicios
from .models import Reclamo


class CasoEnlazadoSerializer(serializers.Serializer):
    id = serializers.UUIDField(source='pk')
    codigo = serializers.CharField()


class ReclamoSerializer(serializers.ModelSerializer):
    registrado_por = serializers.CharField(source='registrado_por.usuario.nombre_visible')
    caso_rehecho = CasoEnlazadoSerializer(allow_null=True)

    class Meta:
        model = Reclamo
        fields = ['id', 'motivo', 'detalle', 'registrado_por', 'creado', 'caso_rehecho']
        read_only_fields = fields


class RehaceSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    motivo = serializers.CharField()
    detalle = serializers.CharField(allow_blank=True)


class ReclamosDelCasoSerializer(serializers.Serializer):
    #: Los reclamos sobre este caso, el último primero.
    reclamos = ReclamoSerializer(many=True)
    #: Si este caso se abrió para rehacer otro: de cuál viene y por qué.
    rehace = RehaceSerializer(allow_null=True)


class NuevoReclamoSerializer(serializers.Serializer):
    motivo = serializers.CharField(max_length=40)
    detalle = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')
    rehacer = serializers.BooleanField(required=False, default=False)
    #: Para cuándo se promete el caso nuevo, si se rehace. Se puede poner después.
    fecha_prometida = serializers.DateField(required=False, allow_null=True, default=None)


def _consulta():
    return Reclamo.objects.select_related('registrado_por__usuario', 'caso_rehecho').prefetch_related(
        'caso_rehecho__trabajos__item__familia'
    )


class ReclamosView(LaboratorioScopedMixin, APIView):
    def _caso(self, request, pk):
        return self.get_scoped_object(request, Caso, pk=pk)

    @extend_schema(responses=ReclamosDelCasoSerializer)
    def get(self, request, pk):
        caso = self._caso(request, pk)
        reclamos = _consulta().filter(caso=caso)
        origen = (
            Reclamo.objects.filter(caso_rehecho=caso)
            .select_related('caso')
            .prefetch_related('caso__trabajos__item__familia')
            .first()
        )
        rehace = (
            {'caso': origen.caso_id, 'codigo': origen.caso.codigo, 'motivo': origen.motivo, 'detalle': origen.detalle}
            if origen
            else None
        )
        return Response(ReclamosDelCasoSerializer({'reclamos': reclamos, 'rehace': rehace}).data)

    @extend_schema(request=NuevoReclamoSerializer, responses={201: ReclamoSerializer})
    def post(self, request, pk):
        caso = self._caso(request, pk)
        datos = NuevoReclamoSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        reclamo = servicios.registrar_reclamo(request, caso, **datos.validated_data)
        return Response(ReclamoSerializer(_consulta().get(pk=reclamo.pk)).data, status=status.HTTP_201_CREATED)


class MotivosSerializer(serializers.Serializer):
    motivos = serializers.ListField(child=serializers.CharField(max_length=40, allow_blank=True), max_length=20)

    def validate_motivos(self, motivos):
        vistos, limpios = set(), []
        for motivo in (m.strip() for m in motivos):
            if motivo and motivo.casefold() not in vistos:
                vistos.add(motivo.casefold())
                limpios.append(motivo)
        if not limpios:
            raise serializers.ValidationError('Tiene que haber al menos un motivo.')
        return limpios


class MotivosView(LaboratorioScopedMixin, APIView):
    """Los motivos de reclamo del laboratorio. Los lee quien registra o mira reclamos; los cambia
    Administración, como los tipos de nota del pizarrón."""

    @extend_schema(responses=MotivosSerializer)
    def get(self, request):
        membresia = self.get_membresia(request)
        if not (puede(membresia, Accion.VER_PERFILES) or puede(membresia, Accion.CONFIGURAR_LABORATORIO)):
            raise PermissionDenied('Tu rol no puede hacer esto.')
        return Response(MotivosSerializer({'motivos': membresia.laboratorio.motivos_de_reclamo}).data)

    @extend_schema(request=MotivosSerializer, responses=MotivosSerializer)
    def put(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.CONFIGURAR_LABORATORIO, 'Los motivos los cambia Administración.')
        datos = MotivosSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        laboratorio = membresia.laboratorio
        antes = {'motivos': list(laboratorio.motivos_de_reclamo)}
        laboratorio.motivos_de_reclamo = datos.validated_data['motivos']
        laboratorio.save(update_fields=['motivos_de_reclamo'])
        registrar(
            request,
            'motivos_de_reclamo_cambiados',
            laboratorio,
            antes=antes,
            despues={'motivos': laboratorio.motivos_de_reclamo},
        )
        return Response(MotivosSerializer({'motivos': laboratorio.motivos_de_reclamo}).data)
