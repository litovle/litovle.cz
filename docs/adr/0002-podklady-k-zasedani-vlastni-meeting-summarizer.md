# Zasedání dodává usneseni-mesta, podklady z nahrávek meeting-summarizer, web je jen spojuje

Sekce zastupitelstva má zůstat aktuální i tehdy, když město nezveřejní nahrávku. Seznam zasedání, body programu a výsledky hlasování proto exportuje `usneseni-mesta` z úředních dokumentů; vše, co pochází z nahrávky (odkaz na záznam, přepis, shrnutí), exportuje `meeting-summarizer`. Tento web oba zdroje spojuje podle volebního období a čísla zasedání, protože samotné číslo se v každém období opakuje.

## Considered Options

- **Ruční seznam podkladů v tomto repozitáři:** další místo k údržbě, které by zastarávalo.
- **Vše v jednom exportu z usneseni-mesta:** nový export by mohl přepsat podklady z nahrávek a oba projekty by na sobě závisely.

## Consequences

Každý projekt zapisuje jen vlastní soubory. Zasedání bez podkladů se zobrazí s usneseními; podklady bez odpovídajícího zasedání jsou chyba.
