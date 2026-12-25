# Vzhled Litovle v datech se nastavuje ve frameworku, importované soubory se zde neupravují

Stránky v `data/` vytváří `municipal-development-framework` jako schválené vydání, jehož soubory chrání kontrolní součty v manifestu. Aby odpovídaly vzhledu Litovle.cz, dostane framework obecnou volbu identity webu (název, logo, odkaz domů, hlavní menu, barvy) a výsledek se importuje beze změn. Kontrola tak dál zaručuje, že zveřejněné soubory jsou přesně ty schválené.

## Considered Options

- **Vzhled Litovle.cz napevno ve frameworku:** framework má sloužit i jiným obcím.
- **Úprava souborů po importu do tohoto repozitáře:** vyžadovala by oslabit kontrolu součtů.

## Consequences

Každá změna vzhledu `data/` vyžaduje nové sestavení a schválení vydání. Barvy grafů a map identita webu nemění, protože nesou význam.
