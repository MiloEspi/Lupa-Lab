from django.db import migrations, models

# Copia de la semilla al momento de esta migración: si la semilla cambia, esto no.
CATEGORIAS = {
    'fija': ['Prótesis fija', 'Incrustaciones', 'Coronas', 'Coronas metalocerámicas', 'Coronas libres de metal', 'Carillas'],
    'implantes': ['Implantes', 'Prótesis híbrida', 'Estructuras en titanio'],
    'removible': [
        'Rodete de registro',
        'Prótesis de acrílico',
        'Prótesis de nylon (Deflex)',
        'Prótesis de cromo',
        'PPR fresadas en PMMA',
    ],
}


def ubicar_familias(apps, _schema):
    Familia = apps.get_model('catalogo', 'Familia')
    for categoria, nombres in CATEGORIAS.items():
        Familia.objects.filter(nombre__in=nombres).update(categoria=categoria)


class Migration(migrations.Migration):
    dependencies = [
        ('catalogo', '0004_checklists_por_tipo'),
    ]

    operations = [
        migrations.AddField(
            model_name='familia',
            name='categoria',
            field=models.CharField(
                choices=[
                    ('fija', 'Prótesis fija'),
                    ('implantes', 'Sobre implantes'),
                    ('removible', 'Prótesis removible'),
                    ('otros', 'Otros trabajos'),
                ],
                default='otros',
                max_length=12,
            ),
        ),
        migrations.RunPython(ubicar_familias, migrations.RunPython.noop),
    ]
