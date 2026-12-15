"""API del pizarrón del día (S14d). Las reglas viven en `servicios.py`."""

from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from auditoria.servicios import registrar
from casos.models import Caso
from cuentas.models import Membresia, Rol
from cuentas.permisos import Accion, LaboratorioScopedMixin, exigir, puede
from directorio.models import Cliente, Profesional

from . import servicios
from .models import NotaDelDia

#: Las horas viajan como "09:00": así se muestran y así se eligen.
FORMATO_HORA = '%H:%M'


class NotaDelDiaSerializer(serializers.ModelSerializer):
    hora = serializers.TimeField(format=FORMATO_HORA, read_only=True, allow_null=True)
    profesional_nombre = serializers.CharField(source='profesional.nombre_completo', default=None, read_only=True)
    cliente_nombre = serializers.CharField(source='cliente.razon_social', default=None, read_only=True)
    caso_codigo = serializers.CharField(source='caso.codigo', default=None, read_only=True)
    para_nombre = serializers.CharField(source='para_membresia.usuario.nombre_visible', default=None, read_only=True)
    creada_por_nombre = serializers.CharField(source='creada_por.usuario.nombre_visible', read_only=True)
    hecha = serializers.BooleanField(read_only=True)
    hecha_por_nombre = serializers.CharField(source='hecha_por.usuario.nombre_visible', default=None, read_only=True)
    #: La persona que mira la puede editar o borrar (su autor o Supervisión).
    puede_editar = serializers.SerializerMethodField()

    class Meta:
        model = NotaDelDia
        fields = [
            'id',
            'fecha',
            'hora',
            'tipo',
            'texto',
            'profesional',
            'profesional_nombre',
            'cliente',
            'cliente_nombre',
            'caso',
            'caso_codigo',
            'para_membresia',
            'para_nombre',
            'para_rol',
            'creada_por_nombre',
            'hecha',
            'hecha_por_nombre',
            'hecha_en',
            'puede_editar',
        ]
        read_only_fields = fields

    @extend_schema_field(bool)
    def get_puede_editar(self, nota) -> bool:
        return servicios.puede_cambiar(self.context['membresia'], nota)


class NotaEntradaSerializer(serializers.Serializer):
    fecha = serializers.DateField(required=False)
    hora = serializers.TimeField(required=False, allow_null=True)
    tipo = serializers.CharField(max_length=40)
    texto = serializers.CharField(max_length=300)
    profesional = serializers.UUIDField(required=False, allow_null=True)
    cliente = serializers.UUIDField(required=False, allow_null=True)
    caso = serializers.UUIDField(required=False, allow_null=True)
    para_membresia = serializers.UUIDField(required=False, allow_null=True)
    para_rol = serializers.ChoiceField(choices=Rol.choices, required=False, allow_null=True)

    def validate_tipo(self, tipo):
        tipos = self.context['laboratorio'].tipos_de_nota
        if tipo not in tipos:
            raise serializers.ValidationError(f'Elegí uno de: {", ".join(tipos)}.')
        return tipo

    def validate_texto(self, texto):
        texto = texto.strip()
        if not texto:
            raise serializers.ValidationError('Escribí qué hay que anotar.')
        return texto

    def validate(self, datos):
        laboratorio = self.context['laboratorio']
        # Todo lo que se nombra tiene que ser de este laboratorio: un id de otro es un error, no un 404.
        for campo, modelo, filtros in [
            ('profesional', Profesional, {}),
            ('cliente', Cliente, {}),
            ('caso', Caso, {}),
            ('para_membresia', Membresia, {'activa': True}),
        ]:
            valor = datos.get(campo)
            if valor is None:
                continue
            objeto = modelo.objects.filter(pk=valor, **{'laboratorio': laboratorio, **filtros}).first()
            if objeto is None:
                raise serializers.ValidationError({campo: ['No es de este laboratorio.']})
            datos[campo] = objeto
        if datos.get('para_membresia') is not None and datos.get('para_rol') is not None:
            raise serializers.ValidationError({'para_rol': ['Es para una persona o para un rol, no para los dos.']})
        return datos


def _fecha(request):
    texto = request.query_params.get('fecha')
    return serializers.DateField().run_validation(texto) if texto else timezone.localdate()


def serializar(notas, membresia, many=True):
    return NotaDelDiaSerializer(notas, many=many, context={'membresia': membresia}).data


class NotasView(LaboratorioScopedMixin, APIView):
    @extend_schema(
        parameters=[OpenApiParameter('fecha', str, required=False, description='AAAA-MM-DD; sin fecha, hoy')],
        responses=NotaDelDiaSerializer(many=True),
    )
    def get(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.VER_HOY, 'El pizarrón es del equipo.')
        return Response(serializar(servicios.notas_del_dia(membresia.laboratorio, _fecha(request)), membresia))

    @extend_schema(request=NotaEntradaSerializer, responses={201: NotaDelDiaSerializer})
    def post(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.USAR_PIZARRON, 'El pizarrón lo usa el equipo.')
        datos = NotaEntradaSerializer(data=request.data, context={'laboratorio': membresia.laboratorio})
        datos.is_valid(raise_exception=True)
        nota = servicios.crear(request, dict(datos.validated_data))
        return Response(
            serializar(servicios._consulta().get(pk=nota.pk), membresia, many=False), status=status.HTTP_201_CREATED
        )


class _ConNota(LaboratorioScopedMixin):
    def _obtener(self, request, pk):
        # Una nota de otro laboratorio da 404, igual que una que no existe.
        return get_object_or_404(servicios._consulta().filter(laboratorio=self.get_laboratorio(request)), pk=pk)


class NotaView(_ConNota, APIView):
    @extend_schema(request=NotaEntradaSerializer, responses=NotaDelDiaSerializer)
    def patch(self, request, pk):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.USAR_PIZARRON, 'El pizarrón lo usa el equipo.')
        nota = self._obtener(request, pk)
        datos = NotaEntradaSerializer(data=request.data, partial=True, context={'laboratorio': membresia.laboratorio})
        datos.is_valid(raise_exception=True)
        nota = servicios.editar(request, nota, dict(datos.validated_data))
        return Response(serializar(servicios._consulta().get(pk=nota.pk), membresia, many=False))

    @extend_schema(responses={204: None})
    def delete(self, request, pk):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.USAR_PIZARRON, 'El pizarrón lo usa el equipo.')
        servicios.borrar(request, self._obtener(request, pk))
        return Response(status=status.HTTP_204_NO_CONTENT)


class HechaSerializer(serializers.Serializer):
    hecha = serializers.BooleanField()


class NotaHechaView(_ConNota, APIView):
    @extend_schema(request=HechaSerializer, responses=NotaDelDiaSerializer)
    def post(self, request, pk):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.USAR_PIZARRON, 'El pizarrón lo usa el equipo.')
        nota = self._obtener(request, pk)
        datos = HechaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        servicios.marcar_hecha(request, nota, datos.validated_data['hecha'])
        return Response(serializar(servicios._consulta().get(pk=nota.pk), membresia, many=False))


# --- Tipos de nota y a quién se le puede anotar ------------------------------------------------------


class PersonaSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    nombre = serializers.CharField()
    roles = serializers.ListField(child=serializers.CharField())


class ConfigDelPizarronSerializer(serializers.Serializer):
    tipos = serializers.ListField(child=serializers.CharField(max_length=40, allow_blank=True), max_length=20)
    personas = PersonaSerializer(many=True, read_only=True)

    def validate_tipos(self, tipos):
        vistos, limpios = set(), []
        for tipo in (t.strip() for t in tipos):
            if tipo and tipo.casefold() not in vistos:
                vistos.add(tipo.casefold())
                limpios.append(tipo)
        if not limpios:
            raise serializers.ValidationError('Tiene que haber al menos un tipo de nota.')
        return limpios


class ConfigDelPizarronView(LaboratorioScopedMixin, APIView):
    """Los tipos de nota del laboratorio y a quién se le puede dejar una nota. Los lee quien usa el
    pizarrón (y Administración, que los cambia)."""

    def _datos(self, laboratorio):
        return ConfigDelPizarronSerializer(
            {'tipos': laboratorio.tipos_de_nota, 'personas': servicios.personas_para_anotar(laboratorio)}
        ).data

    @extend_schema(responses=ConfigDelPizarronSerializer)
    def get(self, request):
        membresia = self.get_membresia(request)
        if not (puede(membresia, Accion.USAR_PIZARRON) or puede(membresia, Accion.CONFIGURAR_LABORATORIO)):
            raise PermissionDenied('Tu rol no puede hacer esto.')
        return Response(self._datos(membresia.laboratorio))

    @extend_schema(request=ConfigDelPizarronSerializer, responses=ConfigDelPizarronSerializer)
    def put(self, request):
        membresia = self.get_membresia(request)
        exigir(membresia, Accion.CONFIGURAR_LABORATORIO, 'Los tipos de nota los cambia Administración.')
        datos = ConfigDelPizarronSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        laboratorio = membresia.laboratorio
        antes = {'tipos': list(laboratorio.tipos_de_nota)}
        laboratorio.tipos_de_nota = datos.validated_data['tipos']
        laboratorio.save(update_fields=['tipos_de_nota'])
        registrar(
            request, 'tipos_de_nota_cambiados', laboratorio, antes=antes, despues={'tipos': laboratorio.tipos_de_nota}
        )
        return Response(self._datos(laboratorio))
