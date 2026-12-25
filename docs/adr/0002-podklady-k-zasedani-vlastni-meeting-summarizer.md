# Zasedání dodává usneseni-mesta, podklady z nahrávek meeting-summarizer, web je jen spojuje

Sekce zastupitelstva má zůstat aktuální i tehdy, když město nezveřejní nahrávku. Zasedání a usnesení proto dodává `usneseni-mesta` z úředních dokumentů jako stránky v `usneseni/`; vše, co pochází z nahrávky (odkaz na záznam, přepis, shrnutí), exportuje `meeting-summarizer`. Tento web z těchto stránek sestaví seznam, odkáže na ně a připojí podklady podle volebního období a čísla zasedání, protože samotné číslo se v každém období opakuje.

## Considered Options

- **Ruční seznam podkladů v tomto repozitáři:** další místo k údržbě, které by zastarávalo.
- **Vše v jednom exportu z usneseni-mesta:** nový export by mohl přepsat podklady z nahrávek a oba projekty by na sobě závisely.
- **Body a texty usnesení i v sekci zastupitelstva:** opakovaly by to, co už ukazují Usnesení.

## Consequences

Každý projekt zapisuje jen vlastní soubory. Zasedání bez podkladů se zobrazí s usneseními; podklady bez odpovídajícího zasedání jsou chyba.
