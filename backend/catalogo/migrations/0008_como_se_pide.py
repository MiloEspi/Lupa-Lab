from django.db import migrations, models

# Copia de catalogo/pedido.py al momento de esta migración: si eso cambia, esto no.
POR_CODIGO = [
    ('PUE-', 'fijos', 'Puente', 'piezas'),
    ('IMP-COR', 'fijos', 'Corona', 'pieza'),
    ('COR-', 'fijos', 'Corona', 'pieza'),
    ('CAR-', 'fijos', 'Carilla', 'piezas'),
    ('INC-', 'fijos', 'Incrustación', 'pieza'),
    ('PER-', 'fijos', 'Perno', 'pieza'),
    ('ACR-COM', 'removible', 'Completa', 'arcada'),
    ('ACR-CIN', 'removible', 'Completa', 'arcada'),
    ('NYL-COM', 'removible', 'Completa', 'arcada'),
    ('NYL-CIN', 'removible', 'Completa', 'arcada'),
    ('ACR-', 'removible', 'Parcial', 'piezas'),
    ('NYL-', 'removible', 'Parcial', 'piezas'),
    ('CRO-', 'removible', 'Parcial', 'piezas'),
    ('PPR-', 'removible', 'Parcial', 'piezas'),
    ('HIB-', 'implantes', 'Híbrida', 'arcada'),
    ('PRO-HIB', 'implantes', 'Híbrida', 'arcada'),
    ('IMP-BAR', 'implantes', 'Barra', 'arcada'),
    ('IMP-CBA', 'implantes', 'Barra', 'arcada'),
    ('TIT-BAR', 'implantes', 'Barra', 'arcada'),
    ('IMP-PRO', 'implantes', 'Sobredentadura', 'arcada'),
    ('IMP-CUB', 'consultorio', 'Cubeta', 'arcada'),
    ('IMP-LLA', 'consultorio', 'Llave de comprobación', 'arcada'),
    ('IMP-', 'implantes', 'Pilar o UCLA', 'pieza'),
    ('TIT-', 'implantes', 'Pilar o UCLA', 'pieza'),
    ('PLA-BLA', 'placas', 'Placa de blanqueamiento', 'arcada'),
    ('PLA-PRO', 'placas', 'Protector bucal', 'arcada'),
    ('PLA-', 'placas', 'Placa', 'arcada'),
    ('REP-REB', 'arreglos', 'Rebasado', 'ninguno'),
    ('REP-DIE', 'arreglos', 'Agregado de diente', 'ninguno'),
    ('REP-RET', 'arreglos', 'Agregado de retenedor', 'ninguno'),
    ('REP-', 'arreglos', 'Reparación', 'ninguno'),
    ('ROD-', 'consultorio', 'Rodete de registro', 'arcada'),
    ('3D-MOD', 'consultorio', 'Modelos', 'ninguno'),
    ('3D-ENC', 'consultorio', 'Encerado de diagnóstico', 'ninguno'),
    ('3D-GUI', 'consultorio', 'Guía quirúrgica', 'ninguno'),
    ('3D-MA', 'consultorio', 'Maqueta', 'ninguno'),
    ('3D-PRV', 'consultorio', 'Provisorio impreso', 'ninguno'),
    ('3D-', 'consultorio', 'Impresión 3D', 'ninguno'),
]

#: Los puentes nuevos copian la ruta, el checklist y los días de la corona del mismo material.
PUENTES = [
    ('PUE-PRV', 'Puente provisorio (PMMA)', ['PMMA'], 'COR-PRV'),
    ('PUE-ZE', 'Puente de zirconio estratificado', ['Zirconio'], 'COR-ZE'),
    ('PUE-DS', 'Puente de disilicato de litio', ['Disilicato'], 'COR-DS'),
    ('PUE-ZM', 'Puente de zirconio monolítico', ['Zirconio'], 'COR-ZM'),
    ('PUE-MC', 'Puente metalocerámico', ['Porcelana'], 'COR-BIZ'),
]


def ubicar(apps, _schema):
    Item = apps.get_model('catalogo', 'ItemCatalogo')
    for item in Item.objects.all():
        for prefijo, grupo, que_es, donde in POR_CODIGO:
            if item.codigo.upper().startswith(prefijo):
                item.grupo, item.que_es, item.donde = grupo, que_es, donde
                item.save(update_fields=['grupo', 'que_es', 'donde'])
                break
    for codigo, nombre, materiales, corona in PUENTES:
        for base in Item.objects.filter(codigo=corona):
            if Item.objects.filter(laboratorio_id=base.laboratorio_id, codigo=codigo).exists():
                continue
            datos = ['Piezas' if d == 'Pieza' else d for d in base.datos_pedidos]
            Item.objects.create(
                laboratorio_id=base.laboratorio_id,
                familia_id=base.familia_id,
                nombre=nombre,
                codigo=codigo,
                materiales=materiales,
                datos_pedidos=datos,
                plantilla_etapas_id=base.plantilla_etapas_id,
                plantilla_checklist_id=base.plantilla_checklist_id,
                dias_minimos=base.dias_minimos,
                grupo='fijos',
                que_es='Puente',
                donde='piezas',
            )


class Migration(migrations.Migration):
    dependencies = [('catalogo', '0007_alter_pasoplantilla_rol')]

    operations = [
        migrations.AddField(
            model_name='itemcatalogo',
            name='grupo',
            field=models.CharField(
                blank=True,
                choices=[
                    ('fijos', 'Dientes fijos'),
                    ('removible', 'Prótesis removible'),
                    ('implantes', 'Sobre implantes'),
                    ('placas', 'Placas y protectores'),
                    ('arreglos', 'Arreglos'),
                    ('consultorio', 'Para el consultorio'),
                ],
                default='',
                max_length=12,
            ),
        ),
        migrations.AddField(
            model_name='itemcatalogo',
            name='que_es',
            field=models.CharField(blank=True, default='', max_length=60, verbose_name='qué es'),
        ),
        migrations.AddField(
            model_name='itemcatalogo',
            name='donde',
            field=models.CharField(
                blank=True,
                choices=[
                    ('pieza', 'Una pieza'),
                    ('piezas', 'Varias piezas'),
                    ('arcada', 'Una arcada'),
                    ('ninguno', 'No lleva pieza'),
                ],
                default='',
                max_length=10,
                verbose_name='dónde',
            ),
        ),
        migrations.RunPython(ubicar, migrations.RunPython.noop),
    ]
