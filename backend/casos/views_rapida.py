"""API del alta rápida (S14e): `POST /api/casos/rapida` y `POST /api/casos/{id}/completar`."""

from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from catalogo.models import ItemCatalogo
from cuentas.permisos import LaboratorioScopedMixin
from directorio.models import Cliente, Profesional

from . import rapida
from .models import CAMPOS_DE_FICHA, Arcada, Trabajo
from .validadores import validar_piezas
from .views import CasoSerializer, _validar_cambios, get_caso, validar_horario


class AltaRapidaSerializer(serializers.Serializer):
    profesional = serializers.PrimaryKeyRelatedField(queryset=Profesional.objects.none())
    cliente = serializers.PrimaryKeyRelatedField(
        queryset=Cliente.objects.none(),
        required=False,
        allow_null=True,
        default=None,
        help_text='Solo si el odontólogo trabaja con varias clínicas.',
    )
    item = serializers.PrimaryKeyRelatedField(queryset=ItemCatalogo.objects.none())
    piezas = serializers.ListField(
        child=serializers.CharField(max_length=2), required=False, default=list, max_length=32, help_text='FDI: ["36"]'
    )
    fecha_prometida = serializers.DateField(required=False, allow_null=True, default=None)
    hora_despacho = serializers.TimeField(required=False, allow_null=True, default=None)
    #: Lo artesanal: casi siempre llega la impresión con el cadete.
    llega_impresion = serializers.BooleanField(required=False, default=True)
    segundos_carga = serializers.IntegerField(required=False, allow_null=True, default=None, min_value=0)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        laboratorio = self.context.get('laboratorio')
        if laboratorio is None:  # el generador del esquema lo arma sin contexto
            return
        self.fields['profesional'].queryset = Profesional.objects.filter(laboratorio=laboratorio, activo=True)
        self.fields['cliente'].queryset = Cliente.objects.filter(laboratorio=laboratorio, activo=True)
        self.fields['item'].queryset = ItemCatalogo.objects.filter(laboratorio=laboratorio, activo=True)

    def validate_piezas(self, piezas):
        validar_piezas(dict.fromkeys(piezas, {}))
        return list(dict.fromkeys(piezas))

    def validate(self, datos):
        fecha = datos.get('fecha_prometida')
        if fecha is not None and fecha < timezone.localdate():
            raise serializers.ValidationError({'fecha_prometida': ['La fecha prometida ya pasó.']})
        validar_horario(self.context['laboratorio'], fecha, datos.get('hora_despacho'))
        return datos


class TrabajoACompletarSerializer(serializers.Serializer):
    trabajo = serializers.UUIDField()
    piezas = serializers.JSONField(required=False)
    arcada = serializers.ChoiceField(choices=Arcada.choices, required=False)
    material = serializers.CharField(max_length=60, required=False, allow_blank=True)
    color = serializers.CharField(max_length=10, required=False, allow_blank=True)
    soporte = serializers.ChoiceField(choices=Trabajo.Soporte.choices, required=False)
    implante_marca = serializers.CharField(max_length=60, required=False, allow_blank=True)
    implante_diametro = serializers.CharField(max_length=20, required=False, allow_blank=True)
    implante_conexion = serializers.CharField(max_length=40, required=False, allow_blank=True)
    observaciones = serializers.CharField(required=False, allow_blank=True)

    def validate(self, datos):
        caso = self.context['caso']
        trabajo = next((t for t in caso.trabajos.all() if t.pk == datos['trabajo']), None)
        if trabajo is None:
            raise serializers.ValidationError({'trabajo': ['Ese trabajo no es de este caso.']})
        cambios = {c: datos[c] for c in CAMPOS_DE_FICHA if c in datos}
        # Las mismas reglas que el alta: se arma el trabajo como quedaría y se valida entero.
        return {'trabajo': trabajo, 'campos': _validar_cambios(trabajo, cambios, self.context['laboratorio'])}


class CompletarFichaSerializer(serializers.Serializer):
    paciente = serializers.CharField(max_length=12, required=False, allow_blank=True, help_text='Solo iniciales.')
    observaciones = serializers.CharField(required=False, allow_blank=True)
    trabajos = TrabajoACompletarSerializer(many=True, required=False, default=list)

    def validate_paciente(self, valor):
        return valor.strip().upper()


class AltaRapidaView(LaboratorioScopedMixin, APIView):
    @extend_schema(request=AltaRapidaSerializer, responses={201: CasoSerializer})
    def post(self, request):
        datos = AltaRapidaSerializer(data=request.data, context={'laboratorio': self.get_laboratorio(request)})
        datos.is_valid(raise_exception=True)
        caso = rapida.alta_rapida(request, **datos.validated_data)
        return Response(CasoSerializer(get_caso(self, request, caso.pk)).data, status=status.HTTP_201_CREATED)


class CompletarFichaView(LaboratorioScopedMixin, APIView):
    @extend_schema(request=CompletarFichaSerializer, responses=CasoSerializer)
    def post(self, request, pk):
        caso = get_caso(self, request, pk)
        contexto = {'caso': caso, 'laboratorio': self.get_laboratorio(request)}
        datos = CompletarFichaSerializer(data=request.data, context=contexto)
        datos.is_valid(raise_exception=True)
        datos = dict(datos.validated_data)
        trabajos = [(t['trabajo'], t['campos']) for t in datos.pop('trabajos')]
        rapida.completar_ficha(request, caso, trabajos=trabajos, **datos)
        return Response(CasoSerializer(get_caso(self, request, pk)).data)
