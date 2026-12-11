from django.db.models import BooleanField, ExpressionWrapper, Q
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from cuentas.permisos import LaboratorioScopedMixin

from .models import Aviso
from .servicios import marcar_leidos

#: La Entrada muestra los últimos; los viejos ya leídos no hacen falta.
LIMITE = 100


class AvisoSerializer(serializers.ModelSerializer):
    leido = serializers.SerializerMethodField()
    de = serializers.SerializerMethodField()
    caso_codigo = serializers.CharField(source='caso.codigo', read_only=True)
    paciente = serializers.CharField(source='caso.paciente', read_only=True)
    texto = serializers.SerializerMethodField()
    etapa = serializers.SerializerMethodField()

    class Meta:
        model = Aviso
        fields = ['id', 'tipo', 'creado', 'leido', 'de', 'caso', 'caso_codigo', 'paciente', 'mensaje', 'texto', 'etapa']
        read_only_fields = fields

    def get_leido(self, a) -> bool:
        return a.leido_en is not None

    def get_de(self, a) -> str:
        return a.de.usuario.nombre_visible if a.de else 'Lupa Lab'

    def get_texto(self, a) -> str:
        return a.mensaje.texto if a.mensaje else ''

    def get_etapa(self, a) -> str:
        return a.mensaje.etapa if a.mensaje else ''


class ContadorSerializer(serializers.Serializer):
    no_leidos = serializers.IntegerField()


class LeerSerializer(serializers.Serializer):
    #: Marcar los de un caso (al abrir su conversación). Sin caso ni avisos: todos.
    caso = serializers.UUIDField(required=False, allow_null=True, default=None)
    avisos = serializers.ListField(child=serializers.UUIDField(), required=False, default=list, max_length=200)


class MisAvisosMixin(LaboratorioScopedMixin):
    def mis_avisos(self, request):
        return self.scoped_queryset(request, Aviso).filter(para=self.get_membresia(request))


class AvisosView(MisAvisosMixin, APIView):
    """La Entrada: mis avisos, los no leídos primero y después los más nuevos."""

    @extend_schema(responses=AvisoSerializer(many=True))
    def get(self, request):
        avisos = (
            self.mis_avisos(request)
            .select_related('caso', 'mensaje', 'de__usuario')
            .annotate(sin_leer=ExpressionWrapper(Q(leido_en__isnull=True), output_field=BooleanField()))
            .order_by('-sin_leer', '-creado')[:LIMITE]
        )
        return Response(AvisoSerializer(avisos, many=True).data)


class ContadorView(MisAvisosMixin, APIView):
    """Cuántos avisos sin leer tengo: lo consulta el menú cada tanto, por eso es liviano."""

    @extend_schema(responses=ContadorSerializer)
    def get(self, request):
        return Response({'no_leidos': self.mis_avisos(request).filter(leido_en__isnull=True).count()})


class LeerView(MisAvisosMixin, APIView):
    # Sin auditoría a propósito: "leído" es un estado personal de la Entrada, no un cambio en los
    # datos del laboratorio, y registrarlo llenaría la actividad de ruido cada vez que alguien abre un caso.
    @extend_schema(request=LeerSerializer, responses=ContadorSerializer)
    def post(self, request):
        datos = LeerSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        d = datos.validated_data
        avisos = self.mis_avisos(request)
        if d['caso']:
            avisos = avisos.filter(caso_id=d['caso'])
        if d['avisos']:
            avisos = avisos.filter(pk__in=d['avisos'])
        marcar_leidos(avisos)
        return Response({'no_leidos': self.mis_avisos(request).filter(leido_en__isnull=True).count()})
