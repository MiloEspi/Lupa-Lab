from django.urls import path

from . import views as v

urlpatterns = [
    path('codigo', v.CodigoView.as_view()),
    path('entrar', v.EntrarView.as_view()),
    path('salir', v.SalirView.as_view()),
    path('yo', v.YoView.as_view()),
    path('pedidos', v.PedidosView.as_view()),
    path('pedidos/<uuid:pk>/archivos', v.ArchivosView.as_view()),
    path('pedidos/<uuid:pk>/archivos/<uuid:archivo>/listo', v.ArchivoListoView.as_view()),
    path('pedidos/<uuid:pk>/cerrar', v.CerrarView.as_view()),
    path('subida/<str:token>', v.SubidaLocalView.as_view()),
]
