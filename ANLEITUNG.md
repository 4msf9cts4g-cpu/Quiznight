# QuizNacht Online: Anleitung

Das Quiz-Trinkspiel läuft komplett im Browser. Es wird nichts installiert, weder am Laptop noch am Fernseher. Die Handys verbinden sich über das Internet direkt mit dem Browser am Fernseher.

## Einmalig: Spiel kostenlos online stellen (ca. 10 Minuten)

Am besten machst du das an einem privaten Gerät. Ein Handy reicht auch, weil alle Dateien in einem einzigen Ordner liegen.

1. ZIP-Datei entpacken (am iPhone: in der Dateien-App auf die ZIP tippen).
2. Auf **github.com** ein kostenloses Konto anlegen und einloggen.
3. Oben rechts auf **+** und dann **New repository** tippen.
   - Name: `quiznacht`
   - **Public** auswählen
   - Auf **Create repository** tippen.
4. Auf der nächsten Seite auf den Link **uploading an existing file** tippen.
5. **Alle Dateien** aus dem entpackten Ordner auswählen oder hineinziehen (index.html, play.html, game.js, net.js, tv.js, play.js, style.css, fragen.js, schaetzfragen.js, malwoerter.js, peerjs.min.js, qrcode.js). Dann unten auf **Commit changes** tippen.
6. Oben auf **Settings**, links auf **Pages**.
   - Bei „Branch“ **main** und **/ (root)** wählen, dann **Save**.
7. Ein bis zwei Minuten warten und die Seite neu laden. Oben steht dann deine Adresse, zum Beispiel:
   `https://DEINNAME.github.io/quiznacht/`

Diese Adresse speicherst du dir. Mehr musst du nie wieder einrichten.

## Am Silvesterabend

1. Am Fernseher die Adresse öffnen: per Laptop mit HDMI, im Browser des Smart-TV oder auf einem Fire TV Stick. Chrome, Edge oder Firefox funktionieren am besten.
2. Mit **F11** oder dem Knopf „Vollbild“ unten rechts auf Vollbild schalten.
3. Alle scannen den QR-Code mit der Handykamera und geben ihren Namen ein. Wer nicht scannen kann, öffnet `https://DEINNAME.github.io/quiznacht/play.html` und tippt den **Raumcode** vom Fernseher ein.
4. Rundenzahl und Stärke (**Locker** oder **Party**) wählen und **Spiel starten**.

Wichtig: Den Browser-Tab am Fernseher offen und im Vordergrund lassen, denn dort läuft das Spiel. Wird er neu geladen, ist der Raum gleich wieder da und die Handys verbinden sich selbst neu, der Punktestand beginnt dann aber von vorn.

## Spielablauf und Trinkregeln

- Jede Runde: Die Spieler wählen per Handy eine von drei Kategorien, dann kommen 3 Fragen. Schnelle richtige Antworten bringen mehr Punkte, die letzte Runde zählt doppelt.
- **Falsche oder keine Antwort:** 1 Schluck.
- **Rundensieger** verteilt Schlücke per Handy (jeder Tipp auf einen Namen ist ein Schluck).
- **Minispiele** nach jeder zweiten Runde: Schätzen, Tipp-Rennen, Reaktion, Montagsmaler. Der Letzte trinkt, der Sieger verteilt.
- **Trinkkarten** zwischen den Runden mit euren Namen: Wasserfall, Schnick Schnack Schnuck, Kategorie-Duell, Daumenmaster und mehr.
- **Finale:** Siegertreppchen, der Letzte trinkt, und die „durstigste Kehle“ wird gekürt.
- **Stärke:** „Party“ bedeutet volle Schlücke, „Locker“ ungefähr die Hälfte.

Jeder trinkt, was er mag: Alkoholfrei mitspielen zählt genauso. Wasser zwischendurch hilft, und wer fährt, bleibt nüchtern.

**Am Fernseher:** Leertaste oder „Weiter“ überspringt Wartezeiten. In der Lobby entfernt das × einen Spieler.

## Wenn etwas nicht klappt

- **Handy zeigt „Spiel nicht gefunden“:** Prüfen, ob die Seite am Fernseher offen ist und den QR-Code zeigt. Dann den Code erneut scannen.
- **Am Fernseher steht „Keine Verbindung zum Vermittlungsserver“:** Das Gerät hat kein Internet, oder ein Firmennetz bzw. eine Firewall blockiert die Verbindung. Dann ein anderes Gerät oder das Heim-WLAN nutzen.
- **Firmenlaptop:** Manche Firmen sperren die nötige Browser-Technik (WebRTC). Klappt es dort nicht, die Adresse einfach am Smart-TV, an einem Fire TV Stick oder an einem privaten Gerät öffnen.
- **Vor Silvester einmal testen**, am besten mit zwei Handys.

## Fragen anpassen

Die Inhalte stehen in `fragen.js`, `schaetzfragen.js` und `malwoerter.js`. Du kannst sie direkt auf GitHub bearbeiten: Datei anklicken, auf den Stift tippen, ändern, **Commit changes**. Nach ein bis zwei Minuten ist die neue Version online.

- Frage: `["Frage", "richtige Antwort", "falsch 1", "falsch 2", "falsch 3"]`. Die richtige Antwort steht immer an zweiter Stelle, das Spiel mischt selbst.
- Neue Kategorie: einen neuen Block mit Namen und mindestens 3 Fragen ergänzen.
- Schätzfrage: `{"q": "Frage", "a": Zahl, "einheit": "Meter"}`

Die Verbindung läuft über den kostenlosen öffentlichen PeerJS-Vermittlungsserver. Er stellt nur den ersten Kontakt her, danach gehen die Spieldaten direkt zwischen den Geräten hin und her.
