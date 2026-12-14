from django.db import migrations


def ordenar_familias(apps, _schema):
    Familia = apps.get_model('catalogo', 'Familia')
    Item = apps.get_model('catalogo', 'ItemCatalogo')
    # La 0005 repartió por nombre exacto: los catálogos viejos con una sola familia "Prótesis"
    # (sobre todo removibles) quedaron en "Otros". Solo se mueve lo que sigue ahí.
    Familia.objects.filter(nombre='Prótesis', categoria='otros').update(categoria='removible')
    # En la semilla, la familia "Prótesis fija" solo tenía pernos y repetía el nombre de su rama.
    for familia in Familia.objects.filter(nombre='Prótesis fija'):
        solo_pernos = not Item.objects.filter(familia=familia).exclude(nombre__startswith='Perno').exists()
        ocupado = Familia.objects.filter(laboratorio_id=familia.laboratorio_id, nombre='Pernos').exists()
        if solo_pernos and not ocupado:
            familia.nombre = 'Pernos'
            familia.save(update_fields=['nombre', 'actualizado'])


class Migration(migrations.Migration):
    dependencies = [('catalogo', '0005_categoria_de_familia')]

    operations = [migrations.RunPython(ordenar_familias, migrations.RunPython.noop)]
