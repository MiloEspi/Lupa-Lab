"""Las vistas de "dónde está el problema" (S14e): el buscador y las esperas de un caso. Leen y no
cambian nada; como el resto del caso, las lee todo el equipo y no la cuenta de la tele."""

from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from cuentas.permisos import LaboratorioScopedMixin

from . import donde
from .models import Caso, EtapaTrabajo, Trabajo


class SemaforoSerializer(serializers.Serializer):
    color = serializers.ChoiceField(choices=['bien', 'atencion', 'problema', 'cerrado'])
    #: Qué lo explica: sirve para elegir el ícono; la frase es lo que se lee.
    motivo = serializers.ChoiceField(
        choices=[
            'bien',
            'listo',
            'sin_leer',
            'pausa',
            'espera',
            'demorada',
            'no_llega',
            'atrasado',
            'entregado',
            'cancelado',
        ]
    )
    frase = serializers.CharField()


class ResultadoSerializer(serializers.Serializer):
    caso = serializers.UUIDField()
    codigo = serializers.CharField()
    linea = serializers.CharField()
    semaforo = SemaforoSerializer()
    estado = serializers.ChoiceField(choices=Caso.Estado.choices)
    paciente = serializers.CharField(allow_blank=True)
    profesional = serializers.CharField()
    urgente = serializers.BooleanField()
    #: Lo mismo que `linea`, por partes, para mostrarlo como ficha.
    donde = serializers.CharField(allow_blank=True)
    quien = serializers.CharField(allow_null=True)
    termina = serializers.CharField(allow_null=True)
    despacho = serializers.CharField(allow_null=True)
    despacho_vencido = serializers.BooleanField()
    trabajo = serializers.CharField(allow_blank=True)
    mas_trabajos = serializers.IntegerField()
    color_familia = serializers.CharField(allow_blank=True)


class BusquedaSerializer(serializers.Serializer):
    resultados = ResultadoSerializer(many=True)


class BuscarView(LaboratorioScopedMixin, APIView):
    """El buscador de todas las pantallas (Ctrl+K): contesta en una línea dónde está cada caso."""

    @extend_schema(
        parameters=[
            OpenApiParameter('q', str, required=True, description='Número, paciente, odontólogo, clínica o pieza')
        ],
        responses=BusquedaSerializer,
    )
    def get(self, request):
        laboratorio = self.get_laboratorio(request)
        resultados = donde.buscar(laboratorio, request.query_params.get('q', ''))
        return Response(BusquedaSerializer({'resultados': resultados}).data)


class TiempoDeEtapaSerializer(serializers.Serializer):
    orden = serializers.IntegerField()
    nombre = serializers.CharField()
    rol = serializers.CharField()
    estado = serializers.ChoiceField(choices=EtapaTrabajo.Estado.choices)
    #: Cuándo le llegó, cuándo alguien la tomó y cuándo se cerró.
    llego = serializers.DateTimeField(allow_null=True)
    iniciada = serializers.DateTimeField(allow_null=True)
    fin = serializers.DateTimeField(allow_null=True)
    quien = serializers.CharField(allow_null=True)
    vence = serializers.DateTimeField(allow_null=True)
    #: Se cerró después del vencimiento.
    tarde = serializers.BooleanField()
    #: En minutos. Vacío cuando no se puede saber (no llegó, o se cerró sin "Iniciar").
    espera_min = serializers.IntegerField(allow_null=True)
    trabajo_min = serializers.IntegerField(allow_null=True)
    total_min = serializers.IntegerField(allow_null=True)


class TiemposDeTrabajoSerializer(serializers.Serializer):
    trabajo = serializers.UUIDField()
    item = serializers.CharField()
    etapas = TiempoDeEtapaSerializer(many=True)
    espera_min = serializers.IntegerField()
    trabajo_min = serializers.IntegerField()
    #: La etapa que más esperó en la fila: casi siempre, dónde estuvo el problema.
    mayor_espera = serializers.CharField(allow_null=True)


class TiemposSerializer(serializers.Serializer):
    ahora = serializers.DateTimeField()
    trabajos = TiemposDeTrabajoSerializer(many=True)


class TiemposView(LaboratorioScopedMixin, APIView):
    """La línea de tiempo del caso: cuánto esperó cada etapa en la fila y cuánto se trabajó."""

    @extend_schema(responses=TiemposSerializer)
    def get(self, request, pk):
        casos = self.scoped_queryset(request, Caso).prefetch_related(
            Prefetch(
                'trabajos',
                queryset=Trabajo.objects.select_related('item').prefetch_related(
                    Prefetch(
                        'etapas',
                        queryset=EtapaTrabajo.objects.select_related('hecha_por__usuario', 'iniciada_por__usuario'),
                    )
                ),
            )
        )
        caso = get_object_or_404(casos, pk=pk)
        return Response(TiemposSerializer(donde.tiempos(caso)).data)
