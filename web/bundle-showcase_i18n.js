// /static/showcase_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the samples (web/showcase.js): English and the fourteen other page languages, one table each; a language or
// word that is missing shows in English.
"use strict";
const SHOWCASE_I18N = {
  en: {
    /* hosted */
    "strip.h": "See it on real comics",
    "strip.note": "Old public-domain comics translated with Willtoon, and a short comic of our own. Open one without signing in.",
    /* /hosted */
    "shelf.h": "Try a sample first",
    /* hosted */
    "shelf.note": "Old public-domain comics translated with Willtoon, and one of our own. Read-only: nothing is added to your library.",
    /* /hosted */
    /* oss: "shelf.note": "Old public-domain comics, already translated. Read-only: nothing is added to your library.", */
    "card.name": "Sample {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} pages",
    "card.open": "Open sample {n}: {src} into {to}, {pages} pages",
    "bar.samples": "Samples",
    /* hosted */
    "bar.samplesTitle": "Real comics to look at (read-only)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Real comics translated with Willtoon, to look at (read-only)", */
    "choose.h": "Samples",
    /* hosted */
    "choose.note": "Old public-domain comics translated with Willtoon, and a short comic of our own. Each opens as a project you can look at but not change.",
    /* /hosted */
    /* oss: "choose.note": "Real comics translated with Willtoon. Each opens as a project you can look at but not change.", */
    "view.label": "Sample {n}",
    "view.close": "Close",
    "view.closeSample": "✕ Close the sample",
    "view.other": "Other samples",
    "view.info": "Sources and licence",
    "view.readonly": "A read-only sample: nothing here is saved or sent.",
    "view.placeholder": "Placeholder pictures: the real translations are added before release.",
    "view.error": "This sample could not be loaded. Try again.",
    "pop.title": "This is a sample",
    "pop.text": "Samples can't be edited. In your own projects you can change every box: the translation, the lettering, its size and its place.",
    "pop.own": "Translate your own pages →",
    "pop.ok": "OK",
    "info.h": "Sources and licence",
    "info.work": "Work",
    "info.by": "By",
    "info.published": "Published",
    "info.licence": "Licence",
    "info.pd": "Public domain",
    "info.cc": "CC BY 4.0",
    "info.permission": "Used with the rights holder's written permission",
    "info.own": "Willtoon's own work, all rights reserved",
    "info.holder": "Rights holder",
    "info.scope": "Allowed use",
    "info.basis": "Why it is free to use",
    "info.source": "Source",
    "info.pages": "The pages",
    "info.changes": "Changes",
    "info.made": "How it was made",
    "info.fixes": "{n} fixes made in the editor (wording, lettering, clean-up)",
    "info.noFixes": "No fixes: the app's own result",
    // the sentences of the samples' own files (web/showcase/<id>/meta.json: English), said in the page's language by
    // scSay below: the English here = the file's sentence, its names, titles, publishers and page numbers as {…}
    "say.old.line": "\"{title}\", {issue} ({by}, April 1946), script {script}, art {art}. Public domain (US, not renewed). Translated and relettered with Willtoon; changes made.",
    "say.old.published": "{issue}, cover date April 1946",
    "say.old.us": "US: published 1946 with notice; the copyright was not renewed in 1973–74 (Catalog of Copyright Entries; {source} review; Online Books Page serial record).",
    "say.old.names": "The story's authors are named as on {source}.",
    "say.changes": "Text translated and relettered with Willtoon; the picture is changed only where text was replaced.",
    "say.how": "Translated and lettered with Willtoon, then checked and fixed in its editor",
    "say.ja.line": "{work}. Public domain. Source: {source}. Translated and relettered with Willtoon; changes made.",
    "say.ja.japan": "Japan: the last author died in 1967; the term ended on 2017-12-31 and the 2018 extension revives no expired work. Marked PDM by the National Diet Library.",
    "say.ja.us": "US: published 1926; the restored term ended on 2021-12-31.",
    "say.ja.korea": "Korea: a foreign work whose term has ended in its home country gets no Korean term (Copyright Act art. 3(4)).",
    "say.ja.changes": "Text translated and relettered with Willtoon; the picture is changed only where text was replaced. Not endorsed by the National Diet Library.",
    "say.own.line": "{work} · {holder} · Willtoon's own work. All rights reserved.",
    "say.own.published": "2026, first published as this sample",
    "say.own.scope": "all rights reserved; included only as a sample of this app",
    "say.own.changes": "The Korean pages are the original; the English and Japanese pages are its translations, lettered in the same balloons.",
    "say.own.how": "Our own work: story and characters by {name}",
    "say.role.script": "script",
    "say.role.inks": "pencils and inks",
    "say.role.story": "story",
    "say.role.art": "art",
    "say.role.both": "story and art",
    "say.page": "Page {n}",
    "say.pageShort": "p. {n}",
    "say.pageFrame": "p. {n} (frame {f})",
  },
  de: {
    /* hosted */
    "strip.h": "An echten Comics ansehen",
    "strip.note": "Alte gemeinfreie Comics, mit Willtoon übersetzt, und ein kurzer eigener Comic. Öffne einen, ohne dich anzumelden.",
    /* /hosted */
    "shelf.h": "Probiere zuerst ein Beispiel aus",
    /* hosted */
    "shelf.note": "Alte gemeinfreie Comics, mit Willtoon übersetzt, und ein eigener. Nur lesen: Es wird nichts zu deiner Bibliothek hinzugefügt.",
    /* /hosted */
    /* oss: "shelf.note": "Alte gemeinfreie Comics, schon übersetzt. Nur lesen: Es wird nichts zu deiner Bibliothek hinzugefügt.", */
    "card.name": "Beispiel {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} Seiten",
    "card.open": "Beispiel {n} öffnen: {src} nach {to}, {pages} Seiten",
    "bar.samples": "Beispiele",
    /* hosted */
    "bar.samplesTitle": "Echte Comics zum Ansehen (nur lesen)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Echte Comics, mit Willtoon übersetzt, zum Ansehen (nur lesen)", */
    "choose.h": "Beispiele",
    /* hosted */
    "choose.note": "Alte gemeinfreie Comics, mit Willtoon übersetzt, und ein kurzer eigener Comic. Jeder öffnet sich als Projekt, das du ansehen, aber nicht ändern kannst.",
    /* /hosted */
    /* oss: "choose.note": "Echte Comics, mit Willtoon übersetzt. Jeder öffnet sich als Projekt, das du ansehen, aber nicht ändern kannst.", */
    "view.label": "Beispiel {n}",
    "view.close": "Schließen",
    "view.closeSample": "✕ Beispiel schließen",
    "view.other": "Weitere Beispiele",
    "view.info": "Quellen und Lizenz",
    "view.readonly": "Ein Beispiel zum Lesen: Hier wird nichts gespeichert oder gesendet.",
    "view.placeholder": "Platzhalterbilder: Die echten Übersetzungen kommen vor der Veröffentlichung dazu.",
    "view.error": "Dieses Beispiel konnte nicht geladen werden. Versuch es noch einmal.",
    "pop.title": "Das ist ein Beispiel",
    "pop.text": "Beispiele lassen sich nicht bearbeiten. In deinen eigenen Projekten kannst du jeden Textkasten ändern: die Übersetzung, das Lettering, seine Größe und seine Position.",
    "pop.own": "Übersetze deine eigenen Seiten →",
    "pop.ok": "OK",
    "info.h": "Quellen und Lizenz",
    "info.work": "Werk",
    "info.by": "Von",
    "info.published": "Veröffentlicht",
    "info.licence": "Lizenz",
    "info.pd": "Gemeinfrei",
    "info.cc": "CC BY 4.0",
    "info.permission": "Mit schriftlicher Erlaubnis des Rechteinhabers verwendet",
    "info.own": "Eigenes Werk von Willtoon, alle Rechte vorbehalten",
    "info.holder": "Rechteinhaber",
    "info.scope": "Erlaubte Nutzung",
    "info.basis": "Warum die Nutzung frei ist",
    "info.source": "Quelle",
    "info.pages": "Die Seiten",
    "info.changes": "Änderungen",
    "info.made": "So ist es entstanden",
    "info.fixes": "{n} Korrekturen im Editor (Wortlaut, Lettering, Bereinigung)",
    "info.noFixes": "Keine Korrekturen: das eigene Ergebnis der App",
    "say.old.line": "„{title}“, {issue} ({by}, April 1946), Skript: {script}, Zeichnungen: {art}. Gemeinfrei (USA, Copyright nicht erneuert). Mit Willtoon übersetzt und neu gelettert; Änderungen vorgenommen.",
    "say.old.published": "{issue}, Coverdatum April 1946",
    "say.old.us": "USA: 1946 mit Copyright-Vermerk veröffentlicht; das Copyright wurde 1973–74 nicht erneuert (Catalog of Copyright Entries; Prüfung durch {source}; Periodika-Eintrag der Online Books Page).",
    "say.old.names": "Die Autoren der Geschichte werden so genannt wie auf {source}.",
    "say.changes": "Text mit Willtoon übersetzt und neu gelettert; das Bild ist nur dort verändert, wo Text ersetzt wurde.",
    "say.how": "Mit Willtoon übersetzt und gelettert, dann in dessen Editor geprüft und korrigiert",
    "say.ja.line": "{work}. Gemeinfrei. Quelle: {source}. Mit Willtoon übersetzt und neu gelettert; Änderungen vorgenommen.",
    "say.ja.japan": "Japan: Der letzte der Autoren starb 1967; die Schutzfrist endete am 2017-12-31, und die Verlängerung von 2018 lässt den Schutz abgelaufener Werke nicht wieder aufleben. Von der National Diet Library als PDM gekennzeichnet.",
    "say.ja.us": "USA: 1926 veröffentlicht; die wiederhergestellte Schutzfrist endete am 2021-12-31.",
    "say.ja.korea": "Korea: Ein ausländisches Werk, dessen Schutzfrist in seinem Ursprungsland abgelaufen ist, erhält keine koreanische Schutzfrist (Urheberrechtsgesetz, Art. 3(4)).",
    "say.ja.changes": "Text mit Willtoon übersetzt und neu gelettert; das Bild ist nur dort verändert, wo Text ersetzt wurde. Keine Billigung durch die National Diet Library.",
    "say.own.line": "{work} · {holder} · Eigenes Werk von Willtoon. Alle Rechte vorbehalten.",
    "say.own.published": "2026, erstmals als dieses Beispiel veröffentlicht",
    "say.own.scope": "alle Rechte vorbehalten; nur als Beispiel dieser App enthalten",
    "say.own.changes": "Die koreanischen Seiten sind das Original; die englischen und japanischen Seiten sind dessen Übersetzungen, in denselben Sprechblasen gelettert.",
    "say.own.how": "Unser eigenes Werk: Geschichte und Figuren von {name}",
    "say.role.script": "Skript",
    "say.role.inks": "Bleistift und Tusche",
    "say.role.story": "Geschichte",
    "say.role.art": "Zeichnungen",
    "say.role.both": "Geschichte und Zeichnungen",
    "say.page": "Seite {n}",
    "say.pageShort": "S. {n}",
    "say.pageFrame": "S. {n} (Bild {f})",
  },
  es: {
    /* hosted */
    "strip.h": "Míralo en cómics reales",
    "strip.note": "Cómics antiguos de dominio público traducidos con Willtoon y un cómic corto propio. Abre uno sin iniciar sesión.",
    /* /hosted */
    "shelf.h": "Prueba primero un ejemplo",
    /* hosted */
    "shelf.note": "Cómics antiguos de dominio público traducidos con Willtoon y uno propio. Solo lectura: no se añade nada a tu biblioteca.",
    /* /hosted */
    /* oss: "shelf.note": "Cómics antiguos de dominio público, ya traducidos. Solo lectura: no se añade nada a tu biblioteca.", */
    "card.name": "Ejemplo {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} páginas",
    "card.open": "Abrir el ejemplo {n}: de {src} a {to}, {pages} páginas",
    "bar.samples": "Ejemplos",
    /* hosted */
    "bar.samplesTitle": "Cómics reales para ver (solo lectura)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Cómics reales traducidos con Willtoon, para verlos (solo lectura)", */
    "choose.h": "Ejemplos",
    /* hosted */
    "choose.note": "Cómics antiguos de dominio público traducidos con Willtoon y un cómic corto propio. Cada uno se abre como un proyecto que puedes ver pero no cambiar.",
    /* /hosted */
    /* oss: "choose.note": "Cómics reales traducidos con Willtoon. Cada uno se abre como un proyecto que puedes ver pero no cambiar.", */
    "view.label": "Ejemplo {n}",
    "view.close": "Cerrar",
    "view.closeSample": "✕ Cerrar el ejemplo",
    "view.other": "Otros ejemplos",
    "view.info": "Fuentes y licencia",
    "view.readonly": "Un ejemplo de solo lectura: aquí no se guarda ni se envía nada.",
    "view.placeholder": "Imágenes provisionales: las traducciones reales se añaden antes del lanzamiento.",
    "view.error": "No se pudo cargar este ejemplo. Inténtalo de nuevo.",
    "pop.title": "Esto es un ejemplo",
    "pop.text": "Los ejemplos no se pueden editar. En tus propios proyectos puedes cambiar cada caja de texto: la traducción, la rotulación, su tamaño y su posición.",
    "pop.own": "Traduce tus propias páginas →",
    "pop.ok": "OK",
    "info.h": "Fuentes y licencia",
    "info.work": "Obra",
    "info.by": "Autor",
    "info.published": "Publicación",
    "info.licence": "Licencia",
    "info.pd": "Dominio público",
    "info.cc": "CC BY 4.0",
    "info.permission": "Usada con el permiso escrito del titular de los derechos",
    "info.own": "Obra propia de Willtoon, todos los derechos reservados",
    "info.holder": "Titular de los derechos",
    "info.scope": "Uso permitido",
    "info.basis": "Por qué su uso es libre",
    "info.source": "Fuente",
    "info.pages": "Las páginas",
    "info.changes": "Cambios",
    "info.made": "Cómo se hizo",
    "info.fixes": "{n} correcciones hechas en el editor (texto, rotulación, limpieza)",
    "info.noFixes": "Sin correcciones: es el resultado de la propia app",
    "say.old.line": "«{title}», {issue} ({by}, abril de 1946), guion: {script}, dibujo: {art}. Dominio público (EE. UU., copyright no renovado). Traducido y rotulado de nuevo con Willtoon; se han hecho cambios.",
    "say.old.published": "{issue}, fecha de portada: abril de 1946",
    "say.old.us": "EE. UU.: publicado en 1946 con aviso de copyright; el copyright no se renovó en 1973–74 (Catalog of Copyright Entries; revisión de {source}; registro de publicaciones periódicas de Online Books Page).",
    "say.old.names": "Los autores de la historia se nombran como en {source}.",
    "say.changes": "Texto traducido y rotulado de nuevo con Willtoon; la imagen solo cambia donde se sustituyó texto.",
    "say.how": "Traducido y rotulado con Willtoon; después, revisado y corregido en su editor",
    "say.ja.line": "{work}. Dominio público. Fuente: {source}. Traducido y rotulado de nuevo con Willtoon; se han hecho cambios.",
    "say.ja.japan": "Japón: el último de los autores murió en 1967; el plazo de protección terminó el 2017-12-31 y la ampliación de 2018 no restablece ninguna obra con el plazo ya vencido. Marcado como PDM por la National Diet Library.",
    "say.ja.us": "EE. UU.: publicado en 1926; el plazo restaurado terminó el 2021-12-31.",
    "say.ja.korea": "Corea: una obra extranjera cuyo plazo de protección ha terminado en su país de origen no obtiene plazo coreano (Ley de Derecho de Autor, art. 3(4)).",
    "say.ja.changes": "Texto traducido y rotulado de nuevo con Willtoon; la imagen solo cambia donde se sustituyó texto. Sin respaldo de la National Diet Library.",
    "say.own.line": "{work} · {holder} · Obra propia de Willtoon. Todos los derechos reservados.",
    "say.own.published": "2026, publicado por primera vez como este ejemplo",
    "say.own.scope": "todos los derechos reservados; incluido solo como ejemplo de esta aplicación",
    "say.own.changes": "Las páginas en coreano son el original; las páginas en inglés y japonés son sus traducciones, rotuladas en los mismos globos.",
    "say.own.how": "Obra propia: historia y personajes de {name}",
    "say.role.script": "guion",
    "say.role.inks": "lápiz y tinta",
    "say.role.story": "historia",
    "say.role.art": "dibujo",
    "say.role.both": "historia y dibujo",
    "say.page": "Página {n}",
    "say.pageShort": "pág. {n}",
    "say.pageFrame": "pág. {n} (imagen {f})",
  },
  fr: {
    /* hosted */
    "strip.h": "Voyez-le sur de vraies bandes dessinées",
    "strip.note": "D'anciennes bandes dessinées du domaine public traduites avec Willtoon, et une courte bande dessinée de notre création. Ouvrez-en une sans vous connecter.",
    /* /hosted */
    "shelf.h": "Essayez d'abord un exemple",
    /* hosted */
    "shelf.note": "D'anciennes bandes dessinées du domaine public traduites avec Willtoon, et une de notre création. Lecture seule : rien n'est ajouté à votre bibliothèque.",
    /* /hosted */
    /* oss: "shelf.note": "D'anciennes bandes dessinées du domaine public, déjà traduites. Lecture seule : rien n'est ajouté à votre bibliothèque.", */
    "card.name": "Exemple {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} planches",
    "card.open": "Ouvrir l'exemple {n} : {src} vers {to}, {pages} pages",
    "bar.samples": "Exemples",
    /* hosted */
    "bar.samplesTitle": "De vraies bandes dessinées à regarder (lecture seule)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "De vraies bandes dessinées traduites avec Willtoon, à regarder (lecture seule)", */
    "choose.h": "Exemples",
    /* hosted */
    "choose.note": "D'anciennes bandes dessinées du domaine public traduites avec Willtoon, et une courte bande dessinée de notre création. Chacune s'ouvre comme un projet que vous pouvez regarder mais pas modifier.",
    /* /hosted */
    /* oss: "choose.note": "De vraies bandes dessinées traduites avec Willtoon. Chacune s'ouvre comme un projet que vous pouvez regarder mais pas modifier.", */
    "view.label": "Exemple {n}",
    "view.close": "Fermer",
    "view.closeSample": "✕ Fermer l'exemple",
    "view.other": "Autres exemples",
    "view.info": "Sources et licence",
    "view.readonly": "Un exemple en lecture seule : rien n'est enregistré ni envoyé ici.",
    "view.placeholder": "Images provisoires : les vraies traductions seront ajoutées avant la sortie.",
    "view.error": "Cet exemple n'a pas pu être chargé. Réessayez.",
    "pop.title": "Ceci est un exemple",
    "pop.text": "Les exemples ne peuvent pas être modifiés. Dans vos propres projets, vous pouvez changer chaque zone de texte : la traduction, le lettrage, sa taille et sa place.",
    "pop.own": "Traduisez vos propres pages →",
    "pop.ok": "OK",
    "info.h": "Sources et licence",
    "info.work": "Œuvre",
    "info.by": "Par",
    "info.published": "Publication",
    "info.licence": "Licence",
    "info.pd": "Domaine public",
    "info.cc": "CC BY 4.0",
    "info.permission": "Utilisée avec l'autorisation écrite du titulaire des droits",
    "info.own": "Œuvre propre de Willtoon, tous droits réservés",
    "info.holder": "Titulaire des droits",
    "info.scope": "Usage autorisé",
    "info.basis": "Pourquoi son usage est libre",
    "info.source": "Source",
    "info.pages": "Les pages",
    "info.changes": "Modifications",
    "info.made": "Comment elle a été faite",
    "info.fixes": "{n} corrections effectuées dans l'éditeur (texte, lettrage, nettoyage)",
    "info.noFixes": "Aucune correction : le résultat de l'app seule",
    "say.old.line": "« {title} », {issue} ({by}, avril 1946), scénario : {script}, dessin : {art}. Domaine public (États-Unis, copyright non renouvelé). Traduit et relettré avec Willtoon ; modifications apportées.",
    "say.old.published": "{issue}, date de couverture : avril 1946",
    "say.old.us": "États-Unis : publié en 1946 avec mention de copyright ; le copyright n'a pas été renouvelé en 1973–74 (Catalog of Copyright Entries ; vérification de {source} ; notice de périodique de l'Online Books Page).",
    "say.old.names": "Les auteurs de l'histoire sont nommés comme sur {source}.",
    "say.changes": "Texte traduit et relettré avec Willtoon ; l'image n'est modifiée que là où du texte a été remplacé.",
    "say.how": "Traduit et lettré avec Willtoon, puis vérifié et corrigé dans son éditeur",
    "say.ja.line": "{work}. Domaine public. Source : {source}. Traduit et relettré avec Willtoon ; modifications apportées.",
    "say.ja.japan": "Japon : le dernier des auteurs est mort en 1967 ; la durée de protection a pris fin le 2017-12-31 et la prolongation de 2018 ne fait renaître aucune œuvre dont la protection avait expiré. Marqué PDM par la National Diet Library.",
    "say.ja.us": "États-Unis : publié en 1926 ; la durée de protection rétablie a pris fin le 2021-12-31.",
    "say.ja.korea": "Corée : une œuvre étrangère dont la durée de protection a pris fin dans son pays d'origine n'obtient aucune durée de protection coréenne (loi sur le droit d'auteur, art. 3(4)).",
    "say.ja.changes": "Texte traduit et relettré avec Willtoon ; l'image n'est modifiée que là où du texte a été remplacé. Non approuvé par la National Diet Library.",
    "say.own.line": "{work} · {holder} · Œuvre propre de Willtoon. Tous droits réservés.",
    "say.own.published": "2026, première publication sous la forme de cet exemple",
    "say.own.scope": "tous droits réservés ; inclus uniquement comme exemple de cette application",
    "say.own.changes": "Les pages en coréen sont l'original ; les pages en anglais et en japonais en sont les traductions, lettrées dans les mêmes bulles.",
    "say.own.how": "Notre propre œuvre : histoire et personnages de {name}",
    "say.role.script": "scénario",
    "say.role.inks": "crayonnés et encrage",
    "say.role.story": "histoire",
    "say.role.art": "dessin",
    "say.role.both": "histoire et dessin",
    "say.page": "Page {n}",
    "say.pageShort": "p. {n}",
    "say.pageFrame": "p. {n} (vue {f})",
  },
  id: {
    /* hosted */
    "strip.h": "Lihat pada komik sungguhan",
    "strip.note": "Komik lama berstatus domain publik yang diterjemahkan dengan Willtoon, ditambah satu komik pendek buatan kami sendiri. Buka salah satunya tanpa masuk.",
    /* /hosted */
    "shelf.h": "Coba contoh dulu",
    /* hosted */
    "shelf.note": "Komik lama berstatus domain publik yang diterjemahkan dengan Willtoon, ditambah satu karya kami sendiri. Hanya baca: tidak ada yang ditambahkan ke pustaka Anda.",
    /* /hosted */
    /* oss: "shelf.note": "Komik lama berstatus domain publik, sudah diterjemahkan. Hanya baca: tidak ada yang ditambahkan ke pustaka Anda.", */
    "card.name": "Contoh {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} halaman",
    "card.open": "Buka contoh {n}: {src} ke {to}, {pages} halaman",
    "bar.samples": "Contoh",
    /* hosted */
    "bar.samplesTitle": "Komik sungguhan untuk dilihat (hanya baca)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Komik sungguhan yang diterjemahkan dengan Willtoon, untuk dilihat (hanya baca)", */
    "choose.h": "Contoh",
    /* hosted */
    "choose.note": "Komik lama berstatus domain publik yang diterjemahkan dengan Willtoon, ditambah satu komik pendek buatan kami sendiri. Masing-masing terbuka sebagai proyek yang bisa Anda lihat tetapi tidak bisa diubah.",
    /* /hosted */
    /* oss: "choose.note": "Komik sungguhan yang diterjemahkan dengan Willtoon. Masing-masing terbuka sebagai proyek yang bisa Anda lihat tetapi tidak bisa diubah.", */
    "view.label": "Contoh {n}",
    "view.close": "Tutup",
    "view.closeSample": "✕ Tutup contoh",
    "view.other": "Contoh lain",
    "view.info": "Sumber dan lisensi",
    "view.readonly": "Contoh hanya baca: tidak ada yang disimpan atau dikirim di sini.",
    "view.placeholder": "Gambar sementara: terjemahan sungguhan ditambahkan sebelum rilis.",
    "view.error": "Contoh ini tidak dapat dimuat. Coba lagi.",
    "pop.title": "Ini adalah contoh",
    "pop.text": "Contoh tidak dapat diedit. Di proyek Anda sendiri, Anda bisa mengubah setiap kotak teks: terjemahan, penataan huruf, ukuran, dan posisinya.",
    "pop.own": "Terjemahkan halaman Anda sendiri →",
    "pop.ok": "OK",
    "info.h": "Sumber dan lisensi",
    "info.work": "Karya",
    "info.by": "Oleh",
    "info.published": "Terbit",
    "info.licence": "Lisensi",
    "info.pd": "Domain publik",
    "info.cc": "CC BY 4.0",
    "info.permission": "Dipakai dengan izin tertulis dari pemegang hak",
    "info.own": "Karya Willtoon sendiri, semua hak dilindungi",
    "info.holder": "Pemegang hak",
    "info.scope": "Penggunaan yang diizinkan",
    "info.basis": "Mengapa bebas dipakai",
    "info.source": "Sumber",
    "info.pages": "Halaman",
    "info.changes": "Perubahan",
    "info.made": "Cara pembuatannya",
    "info.fixes": "{n} perbaikan dilakukan di editor (kata-kata, penataan huruf, pembersihan)",
    "info.noFixes": "Tanpa perbaikan: murni hasil aplikasi",
    "say.old.line": "\"{title}\", {issue} ({by}, April 1946), naskah {script}, gambar {art}. Domain publik (AS, hak cipta tidak diperpanjang). Diterjemahkan dan ditata ulang hurufnya dengan Willtoon; ada perubahan yang dibuat.",
    "say.old.published": "{issue}, tanggal sampul April 1946",
    "say.old.us": "AS: terbit tahun 1946 dengan pemberitahuan hak cipta; hak ciptanya tidak diperpanjang pada 1973–74 (Catalog of Copyright Entries; tinjauan {source}; catatan terbitan berkala Online Books Page).",
    "say.old.names": "Nama para pengarang cerita ini ditulis seperti di {source}.",
    "say.changes": "Teks diterjemahkan dan ditata ulang hurufnya dengan Willtoon; gambar hanya diubah di tempat teks diganti.",
    "say.how": "Diterjemahkan dan ditata hurufnya dengan Willtoon, lalu diperiksa dan diperbaiki di editornya",
    "say.ja.line": "{work}. Domain publik. Sumber: {source}. Diterjemahkan dan ditata ulang hurufnya dengan Willtoon; ada perubahan yang dibuat.",
    "say.ja.japan": "Jepang: pengarang terakhir meninggal pada 1967; masa perlindungan berakhir pada 2017-12-31 dan perpanjangan tahun 2018 tidak menghidupkan kembali karya yang masanya sudah habis. Ditandai PDM oleh National Diet Library.",
    "say.ja.us": "AS: terbit tahun 1926; masa perlindungan yang dipulihkan berakhir pada 2021-12-31.",
    "say.ja.korea": "Korea: karya asing yang masa perlindungannya sudah berakhir di negara asalnya tidak mendapat masa perlindungan Korea (Undang-Undang Hak Cipta, pasal 3(4)).",
    "say.ja.changes": "Teks diterjemahkan dan ditata ulang hurufnya dengan Willtoon; gambar hanya diubah di tempat teks diganti. Tidak didukung oleh National Diet Library.",
    "say.own.line": "{work} · {holder} · Karya Willtoon sendiri. Semua hak dilindungi.",
    "say.own.published": "2026, pertama kali terbit sebagai contoh ini",
    "say.own.scope": "semua hak dilindungi; disertakan hanya sebagai contoh aplikasi ini",
    "say.own.changes": "Halaman bahasa Korea adalah aslinya; halaman bahasa Inggris dan Jepang adalah terjemahannya, dengan huruf ditata di balon yang sama.",
    "say.own.how": "Karya kami sendiri: cerita dan tokoh oleh {name}",
    "say.role.script": "naskah",
    "say.role.inks": "pensil dan tinta",
    "say.role.story": "cerita",
    "say.role.art": "gambar",
    "say.role.both": "cerita dan gambar",
    "say.page": "Halaman {n}",
    "say.pageShort": "hlm. {n}",
    "say.pageFrame": "hlm. {n} (gambar {f})",
  },
  it: {
    /* hosted */
    "strip.h": "Guardalo su fumetti veri",
    "strip.note": "Vecchi fumetti di pubblico dominio tradotti con Willtoon e un breve fumetto tutto nostro. Aprine uno senza accedere.",
    /* /hosted */
    "shelf.h": "Prova prima un esempio",
    /* hosted */
    "shelf.note": "Vecchi fumetti di pubblico dominio tradotti con Willtoon e uno tutto nostro. Sola lettura: non viene aggiunto nulla alla tua libreria.",
    /* /hosted */
    /* oss: "shelf.note": "Vecchi fumetti di pubblico dominio, già tradotti. Sola lettura: non viene aggiunto nulla alla tua libreria.", */
    "card.name": "Esempio {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} pagine",
    "card.open": "Apri l'esempio {n}: da {src} a {to}, {pages} pagine",
    "bar.samples": "Esempi",
    /* hosted */
    "bar.samplesTitle": "Fumetti veri da guardare (sola lettura)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Fumetti veri tradotti con Willtoon, da guardare (sola lettura)", */
    "choose.h": "Esempi",
    /* hosted */
    "choose.note": "Vecchi fumetti di pubblico dominio tradotti con Willtoon e un breve fumetto tutto nostro. Ognuno si apre come un progetto che puoi guardare ma non modificare.",
    /* /hosted */
    /* oss: "choose.note": "Fumetti veri tradotti con Willtoon. Ognuno si apre come un progetto che puoi guardare ma non modificare.", */
    "view.label": "Esempio {n}",
    "view.close": "Chiudi",
    "view.closeSample": "✕ Chiudi l'esempio",
    "view.other": "Altri esempi",
    "view.info": "Fonti e licenza",
    "view.readonly": "Un esempio in sola lettura: qui non viene salvato né inviato nulla.",
    "view.placeholder": "Immagini segnaposto: le traduzioni vere vengono aggiunte prima del lancio.",
    "view.error": "Impossibile caricare questo esempio. Riprova.",
    "pop.title": "Questo è un esempio",
    "pop.text": "Gli esempi non si possono modificare. Nei tuoi progetti puoi cambiare ogni riquadro: la traduzione, il lettering, la dimensione e la posizione.",
    "pop.own": "Traduci le tue pagine →",
    "pop.ok": "OK",
    "info.h": "Fonti e licenza",
    "info.work": "Opera",
    "info.by": "Di",
    "info.published": "Pubblicazione",
    "info.licence": "Licenza",
    "info.pd": "Pubblico dominio",
    "info.cc": "CC BY 4.0",
    "info.permission": "Usata con il permesso scritto del titolare dei diritti",
    "info.own": "Opera originale di Willtoon, tutti i diritti riservati",
    "info.holder": "Titolare dei diritti",
    "info.scope": "Uso consentito",
    "info.basis": "Perché è di libero uso",
    "info.source": "Fonte",
    "info.pages": "Le pagine",
    "info.changes": "Modifiche",
    "info.made": "Come è stata fatta",
    "info.fixes": "{n} correzioni fatte nell'editor (testo, lettering, pulizia)",
    "info.noFixes": "Nessuna correzione: è il risultato dell'app stessa",
    "say.old.line": "«{title}», {issue} ({by}, aprile 1946), sceneggiatura: {script}, disegni: {art}. Pubblico dominio (USA, copyright non rinnovato). Traduzione e nuovo lettering con Willtoon; sono state apportate modifiche.",
    "say.old.published": "{issue}, data di copertina: aprile 1946",
    "say.old.us": "USA: pubblicato nel 1946 con avviso di copyright; il copyright non è stato rinnovato nel 1973–74 (Catalog of Copyright Entries; verifica di {source}; scheda dei periodici di Online Books Page).",
    "say.old.names": "Gli autori della storia sono indicati come su {source}.",
    "say.changes": "Testo tradotto e con nuovo lettering fatti con Willtoon; l'immagine è modificata solo dove il testo è stato sostituito.",
    "say.how": "Traduzione e lettering con Willtoon, poi controllo e correzioni nel suo editor",
    "say.ja.line": "{work}. Pubblico dominio. Fonte: {source}. Traduzione e nuovo lettering con Willtoon; sono state apportate modifiche.",
    "say.ja.japan": "Giappone: l'ultimo degli autori è morto nel 1967; la durata della protezione è terminata il 2017-12-31 e l'estensione del 2018 non fa rivivere alcuna opera già scaduta. Contrassegnato come PDM dalla National Diet Library.",
    "say.ja.us": "USA: pubblicato nel 1926; la durata ripristinata è terminata il 2021-12-31.",
    "say.ja.korea": "Corea: un'opera straniera la cui protezione è terminata nel suo Paese d'origine non ottiene alcuna durata di protezione coreana (legge sul diritto d'autore, art. 3(4)).",
    "say.ja.changes": "Testo tradotto e con nuovo lettering fatti con Willtoon; l'immagine è modificata solo dove il testo è stato sostituito. Non approvato dalla National Diet Library.",
    "say.own.line": "{work} · {holder} · Opera originale di Willtoon. Tutti i diritti riservati.",
    "say.own.published": "2026, pubblicato per la prima volta come questo esempio",
    "say.own.scope": "tutti i diritti riservati; incluso solo come esempio di questa app",
    "say.own.changes": "Le pagine in coreano sono l'originale; le pagine in inglese e in giapponese ne sono le traduzioni, con il lettering nelle stesse nuvolette.",
    "say.own.how": "Opera nostra: storia e personaggi di {name}",
    "say.role.script": "sceneggiatura",
    "say.role.inks": "matite e chine",
    "say.role.story": "storia",
    "say.role.art": "disegni",
    "say.role.both": "storia e disegni",
    "say.page": "Pagina {n}",
    "say.pageShort": "pag. {n}",
    "say.pageFrame": "pag. {n} (immagine {f})",
  },
  pl: {
    /* hosted */
    "strip.h": "Zobacz to na prawdziwych komiksach",
    "strip.note": "Stare komiksy z domeny publicznej przetłumaczone w Willtoon i krótki komiks naszego autorstwa. Otwórz jeden bez logowania.",
    /* /hosted */
    "shelf.h": "Najpierw wypróbuj przykład",
    /* hosted */
    "shelf.note": "Stare komiksy z domeny publicznej przetłumaczone w Willtoon i jeden nasz własny. Tylko do czytania: nic nie trafia do twojej biblioteki.",
    /* /hosted */
    /* oss: "shelf.note": "Stare komiksy z domeny publicznej, już przetłumaczone. Tylko do czytania: nic nie trafia do twojej biblioteki.", */
    "card.name": "Przykład {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "Liczba stron: {n}",
    "card.open": "Otwórz przykład {n} ({src} → {to}), liczba stron: {pages}",
    "bar.samples": "Przykłady",
    /* hosted */
    "bar.samplesTitle": "Prawdziwe komiksy do obejrzenia (tylko do czytania)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Prawdziwe komiksy przetłumaczone w Willtoon, do obejrzenia (tylko do czytania)", */
    "choose.h": "Przykłady",
    /* hosted */
    "choose.note": "Stare komiksy z domeny publicznej przetłumaczone w Willtoon i krótki komiks naszego autorstwa. Każdy otwiera się jako projekt, który możesz oglądać, ale bez możliwości zmian.",
    /* /hosted */
    /* oss: "choose.note": "Prawdziwe komiksy przetłumaczone w Willtoon. Każdy otwiera się jako projekt, który możesz oglądać, ale bez możliwości zmian.", */
    "view.label": "Przykład {n}",
    "view.close": "Zamknij",
    "view.closeSample": "✕ Zamknij przykład",
    "view.other": "Inne przykłady",
    "view.info": "Źródła i licencja",
    "view.readonly": "Przykład tylko do czytania: nic tu nie jest zapisywane ani wysyłane.",
    "view.placeholder": "Obrazy zastępcze: prawdziwe tłumaczenia zostaną dodane przed premierą.",
    "view.error": "Nie udało się wczytać tego przykładu. Spróbuj ponownie.",
    "pop.title": "To jest przykład",
    "pop.text": "Przykładów nie można edytować. W swoich projektach możesz zmienić każde pole tekstu: tłumaczenie, składanie tekstu, jego rozmiar i położenie.",
    "pop.own": "Przetłumacz własne strony →",
    "pop.ok": "OK",
    "info.h": "Źródła i licencja",
    "info.work": "Dzieło",
    "info.by": "Autor",
    "info.published": "Wydano",
    "info.licence": "Licencja",
    "info.pd": "Domena publiczna",
    "info.cc": "CC BY 4.0",
    "info.permission": "Użyto za pisemną zgodą właściciela praw",
    "info.own": "Własne dzieło Willtoon, wszelkie prawa zastrzeżone",
    "info.holder": "Właściciel praw",
    "info.scope": "Dozwolone użycie",
    "info.basis": "Dlaczego można tego swobodnie używać",
    "info.source": "Źródło",
    "info.pages": "Strony",
    "info.changes": "Zmiany",
    "info.made": "Jak to powstało",
    "info.fixes": "Poprawki wprowadzone w edytorze (treść, składanie tekstu, czyszczenie): {n}",
    "info.noFixes": "Bez poprawek: to wynik samej aplikacji",
    "say.old.line": "„{title}”, {issue} ({by}, kwiecień 1946), scenariusz: {script}, rysunki: {art}. Domena publiczna (USA, praw autorskich nie odnowiono). Tekst przetłumaczono i złożono na nowo w Willtoon; wprowadzono zmiany.",
    "say.old.published": "{issue}, data na okładce: kwiecień 1946",
    "say.old.us": "USA: wydano w 1946 r. z notą copyright; praw autorskich nie odnowiono w latach 1973–74 (Catalog of Copyright Entries; weryfikacja {source}; rekord czasopisma w Online Books Page).",
    "say.old.names": "Autorów historii podano tak jak w {source}.",
    "say.changes": "Tekst przetłumaczono i złożono na nowo w Willtoon; obraz zmieniono tylko tam, gdzie zastąpiono tekst.",
    "say.how": "Przetłumaczono i złożono w Willtoon, a potem sprawdzono i poprawiono w jego edytorze",
    "say.ja.line": "{work}. Domena publiczna. Źródło: {source}. Tekst przetłumaczono i złożono na nowo w Willtoon; wprowadzono zmiany.",
    "say.ja.japan": "Japonia: ostatni z autorów zmarł w 1967 r.; okres ochrony skończył się 2017-12-31, a przedłużenie z 2018 nie przywraca ochrony utworom, którym już wygasła. Oznaczone jako PDM przez National Diet Library.",
    "say.ja.us": "USA: wydano w 1926 r.; przywrócony okres ochrony skończył się 2021-12-31.",
    "say.ja.korea": "Korea: zagraniczny utwór, którego okres ochrony skończył się w kraju pochodzenia, nie otrzymuje koreańskiego okresu ochrony (ustawa o prawie autorskim, art. 3(4)).",
    "say.ja.changes": "Tekst przetłumaczono i złożono na nowo w Willtoon; obraz zmieniono tylko tam, gdzie zastąpiono tekst. Bez aprobaty National Diet Library.",
    "say.own.line": "{work} · {holder} · Własne dzieło Willtoon. Wszelkie prawa zastrzeżone.",
    "say.own.published": "2026, po raz pierwszy opublikowano jako ten przykład",
    "say.own.scope": "wszelkie prawa zastrzeżone; dołączono tylko jako przykład w tej aplikacji",
    "say.own.changes": "Strony koreańskie są oryginałem; strony angielskie i japońskie to jego tłumaczenia, z tekstem złożonym w tych samych dymkach.",
    "say.own.how": "Nasze własne dzieło: historia i postacie – {name}",
    "say.role.script": "scenariusz",
    "say.role.inks": "ołówek i tusz",
    "say.role.story": "historia",
    "say.role.art": "rysunki",
    "say.role.both": "historia i rysunki",
    "say.page": "Strona {n}",
    "say.pageShort": "s. {n}",
    "say.pageFrame": "s. {n} (klatka {f})",
  },
  pt: {
    /* hosted */
    "strip.h": "Veja em quadrinhos de verdade",
    "strip.note": "Quadrinhos antigos em domínio público traduzidos com o Willtoon e um quadrinho curto feito por nós. Abra um sem entrar na conta.",
    /* /hosted */
    "shelf.h": "Teste um exemplo primeiro",
    /* hosted */
    "shelf.note": "Quadrinhos antigos em domínio público traduzidos com o Willtoon e um feito por nós. Somente leitura: nada é adicionado à sua biblioteca.",
    /* /hosted */
    /* oss: "shelf.note": "Quadrinhos antigos em domínio público, já traduzidos. Somente leitura: nada é adicionado à sua biblioteca.", */
    "card.name": "Exemplo {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} páginas",
    "card.open": "Abrir o exemplo {n}: de {src} para {to}, {pages} páginas",
    "bar.samples": "Exemplos",
    /* hosted */
    "bar.samplesTitle": "Quadrinhos de verdade para ver (somente leitura)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Quadrinhos de verdade traduzidos com o Willtoon, para ver (somente leitura)", */
    "choose.h": "Exemplos",
    /* hosted */
    "choose.note": "Quadrinhos antigos em domínio público traduzidos com o Willtoon e um quadrinho curto feito por nós. Cada um abre como um projeto que você pode ver, mas não alterar.",
    /* /hosted */
    /* oss: "choose.note": "Quadrinhos de verdade traduzidos com o Willtoon. Cada um abre como um projeto que você pode ver, mas não alterar.", */
    "view.label": "Exemplo {n}",
    "view.close": "Fechar",
    "view.closeSample": "✕ Fechar o exemplo",
    "view.other": "Outros exemplos",
    "view.info": "Fontes e licença",
    "view.readonly": "Um exemplo somente leitura: nada aqui é salvo ou enviado.",
    "view.placeholder": "Imagens provisórias: as traduções de verdade são adicionadas antes do lançamento.",
    "view.error": "Não foi possível carregar este exemplo. Tente de novo.",
    "pop.title": "Este é um exemplo",
    "pop.text": "Exemplos não podem ser editados. Nos seus próprios projetos você pode alterar cada caixa de texto: a tradução, o letreiramento, o tamanho e a posição.",
    "pop.own": "Traduza suas próprias páginas →",
    "pop.ok": "OK",
    "info.h": "Fontes e licença",
    "info.work": "Obra",
    "info.by": "Por",
    "info.published": "Publicação",
    "info.licence": "Licença",
    "info.pd": "Domínio público",
    "info.cc": "CC BY 4.0",
    "info.permission": "Usada com a permissão por escrito do detentor dos direitos",
    "info.own": "Obra própria do Willtoon, todos os direitos reservados",
    "info.holder": "Detentor dos direitos",
    "info.scope": "Uso permitido",
    "info.basis": "Por que o uso é livre",
    "info.source": "Fonte",
    "info.pages": "As páginas",
    "info.changes": "Alterações",
    "info.made": "Como foi feito",
    "info.fixes": "{n} correções feitas no editor (texto, letreiramento, limpeza)",
    "info.noFixes": "Sem correções: é o resultado do próprio app",
    "say.old.line": "\"{title}\", {issue} ({by}, abril de 1946), roteiro: {script}, arte: {art}. Domínio público (EUA, copyright não renovado). Tradução e novo letreiramento com o Willtoon; foram feitas alterações.",
    "say.old.published": "{issue}, data de capa: abril de 1946",
    "say.old.us": "EUA: publicado em 1946 com aviso de copyright; o copyright não foi renovado em 1973–74 (Catalog of Copyright Entries; revisão do {source}; registro de periódicos da Online Books Page).",
    "say.old.names": "Os autores da história são citados como no {source}.",
    "say.changes": "Texto traduzido e com novo letreiramento feitos com o Willtoon; a imagem só foi alterada onde o texto foi substituído.",
    "say.how": "Tradução e letreiramento com o Willtoon, depois conferidos e corrigidos no editor do Willtoon",
    "say.ja.line": "{work}. Domínio público. Fonte: {source}. Tradução e novo letreiramento com o Willtoon; foram feitas alterações.",
    "say.ja.japan": "Japão: o último dos autores morreu em 1967; o prazo de proteção terminou em 2017-12-31 e a ampliação de 2018 não restabelece nenhuma obra com o prazo já vencido. Marcado como PDM pela National Diet Library.",
    "say.ja.us": "EUA: publicado em 1926; o prazo restaurado terminou em 2021-12-31.",
    "say.ja.korea": "Coreia: uma obra estrangeira cujo prazo de proteção terminou no país de origem não recebe prazo coreano (Lei de Direitos Autorais, art. 3(4)).",
    "say.ja.changes": "Texto traduzido e com novo letreiramento feitos com o Willtoon; a imagem só foi alterada onde o texto foi substituído. Sem endosso da National Diet Library.",
    "say.own.line": "{work} · {holder} · Obra própria do Willtoon. Todos os direitos reservados.",
    "say.own.published": "2026, publicado pela primeira vez como este exemplo",
    "say.own.scope": "todos os direitos reservados; incluído apenas como exemplo deste aplicativo",
    "say.own.changes": "As páginas em coreano são o original; as páginas em inglês e em japonês são suas traduções, letreiradas nos mesmos balões.",
    "say.own.how": "Obra nossa: história e personagens de {name}",
    "say.role.script": "roteiro",
    "say.role.inks": "lápis e arte-final",
    "say.role.story": "história",
    "say.role.art": "arte",
    "say.role.both": "história e arte",
    "say.page": "Página {n}",
    "say.pageShort": "pág. {n}",
    "say.pageFrame": "pág. {n} (imagem {f})",
  },
  ru: {
    /* hosted */
    "strip.h": "Посмотрите на настоящих комиксах",
    "strip.note": "Старые комиксы в общественном достоянии, переведённые в Willtoon, и наш собственный короткий комикс. Откройте любой без входа в аккаунт.",
    /* /hosted */
    "shelf.h": "Сначала попробуйте на примере",
    /* hosted */
    "shelf.note": "Старые комиксы в общественном достоянии, переведённые в Willtoon, и один наш собственный. Только для чтения: в вашу библиотеку ничего не добавляется.",
    /* /hosted */
    /* oss: "shelf.note": "Старые комиксы в общественном достоянии, уже переведённые. Только для чтения: в вашу библиотеку ничего не добавляется.", */
    "card.name": "Пример {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "Страниц: {n}",
    "card.open": "Открыть пример {n} ({src} → {to}), страниц: {pages}",
    "bar.samples": "Примеры",
    /* hosted */
    "bar.samplesTitle": "Настоящие комиксы для просмотра (только чтение)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Настоящие комиксы, переведённые в Willtoon, для просмотра (только чтение)", */
    "choose.h": "Примеры",
    /* hosted */
    "choose.note": "Старые комиксы в общественном достоянии, переведённые в Willtoon, и наш собственный короткий комикс. Каждый открывается как проект, который можно смотреть, но нельзя менять.",
    /* /hosted */
    /* oss: "choose.note": "Настоящие комиксы, переведённые в Willtoon. Каждый открывается как проект, который можно смотреть, но нельзя менять.", */
    "view.label": "Пример {n}",
    "view.close": "Закрыть",
    "view.closeSample": "✕ Закрыть пример",
    "view.other": "Другие примеры",
    "view.info": "Источники и лицензия",
    "view.readonly": "Пример только для чтения: здесь ничего не сохраняется и не отправляется.",
    "view.placeholder": "Временные картинки: настоящие переводы добавят до выпуска.",
    "view.error": "Не удалось загрузить этот пример. Попробуйте ещё раз.",
    "pop.title": "Это пример",
    "pop.text": "Примеры нельзя редактировать. В своих проектах можно изменить любую рамку текста: перевод, надпись, её размер и положение.",
    "pop.own": "Перевести свои страницы →",
    "pop.ok": "ОК",
    "info.h": "Источники и лицензия",
    "info.work": "Произведение",
    "info.by": "Автор",
    "info.published": "Опубликовано",
    "info.licence": "Лицензия",
    "info.pd": "Общественное достояние",
    "info.cc": "CC BY 4.0",
    "info.permission": "Использовано с письменного разрешения правообладателя",
    "info.own": "Собственное произведение Willtoon, все права защищены",
    "info.holder": "Правообладатель",
    "info.scope": "Разрешённое использование",
    "info.basis": "Почему это можно свободно использовать",
    "info.source": "Источник",
    "info.pages": "Страницы",
    "info.changes": "Изменения",
    "info.made": "Как это сделано",
    "info.fixes": "Исправлений в редакторе (текст, надписи, очистка): {n}",
    "info.noFixes": "Без исправлений: результат работы самого приложения",
    "say.old.line": "«{title}», {issue} ({by}, апрель 1946), сценарий: {script}, рисунок: {art}. Общественное достояние (США, авторское право не продлено). Переведено, надписи сделаны заново в Willtoon; внесены изменения.",
    "say.old.published": "{issue}, дата на обложке: апрель 1946",
    "say.old.us": "США: опубликовано в 1946 году с уведомлением об авторском праве; авторское право не было продлено в 1973–74 годах (Catalog of Copyright Entries; проверка {source}; запись о периодическом издании в Online Books Page).",
    "say.old.names": "Авторы истории указаны так же, как на {source}.",
    "say.changes": "Текст переведён, надписи сделаны заново в Willtoon; рисунок изменён только там, где заменён текст.",
    "say.how": "Переведено, надписи сделаны в Willtoon, затем проверено и исправлено в его редакторе",
    "say.ja.line": "{work}. Общественное достояние. Источник: {source}. Переведено, надписи сделаны заново в Willtoon; внесены изменения.",
    "say.ja.japan": "Япония: последний из авторов умер в 1967 году; срок охраны закончился 2017-12-31, а продление 2018 года не возобновляет охрану произведений, срок которых уже истёк. National Diet Library отметила произведение как PDM.",
    "say.ja.us": "США: опубликовано в 1926 году; восстановленный срок охраны закончился 2021-12-31.",
    "say.ja.korea": "Корея: иностранное произведение, срок охраны которого закончился в стране его происхождения, не получает корейского срока охраны (Закон об авторском праве, ст. 3(4)).",
    "say.ja.changes": "Текст переведён, надписи сделаны заново в Willtoon; рисунок изменён только там, где заменён текст. Не одобрено National Diet Library.",
    "say.own.line": "{work} · {holder} · Собственное произведение Willtoon. Все права защищены.",
    "say.own.published": "2026, впервые опубликовано как этот пример",
    "say.own.scope": "все права защищены; включено только как пример этого приложения",
    "say.own.changes": "Корейские страницы — оригинал; английские и японские страницы — его переводы, с надписями в тех же пузырях.",
    "say.own.how": "Наше собственное произведение: история и персонажи — {name}",
    "say.role.script": "сценарий",
    "say.role.inks": "карандаш и тушь",
    "say.role.story": "сюжет",
    "say.role.art": "рисунок",
    "say.role.both": "сюжет и рисунок",
    "say.page": "Страница {n}",
    "say.pageShort": "с. {n}",
    "say.pageFrame": "с. {n} (кадр {f})",
  },
  uk: {
    /* hosted */
    "strip.h": "Подивіться на справжніх коміксах",
    "strip.note": "Старі комікси в суспільному надбанні, перекладені у Willtoon, і наш власний короткий комікс. Відкрийте будь-який без входу.",
    /* /hosted */
    "shelf.h": "Спершу спробуйте на прикладі",
    /* hosted */
    "shelf.note": "Старі комікси в суспільному надбанні, перекладені у Willtoon, і один наш власний. Лише читання: до вашої бібліотеки нічого не додається.",
    /* /hosted */
    /* oss: "shelf.note": "Старі комікси в суспільному надбанні, уже перекладені. Лише читання: до вашої бібліотеки нічого не додається.", */
    "card.name": "Приклад {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "Сторінок: {n}",
    "card.open": "Відкрити приклад {n} ({src} → {to}), сторінок: {pages}",
    "bar.samples": "Приклади",
    /* hosted */
    "bar.samplesTitle": "Справжні комікси для перегляду (лише читання)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Справжні комікси, перекладені у Willtoon, для перегляду (лише читання)", */
    "choose.h": "Приклади",
    /* hosted */
    "choose.note": "Старі комікси в суспільному надбанні, перекладені у Willtoon, і наш власний короткий комікс. Кожен відкривається як проєкт, який можна переглядати, але не змінювати.",
    /* /hosted */
    /* oss: "choose.note": "Справжні комікси, перекладені у Willtoon. Кожен відкривається як проєкт, який можна переглядати, але не змінювати.", */
    "view.label": "Приклад {n}",
    "view.close": "Закрити",
    "view.closeSample": "✕ Закрити приклад",
    "view.other": "Інші приклади",
    "view.info": "Джерела та ліцензія",
    "view.readonly": "Приклад лише для читання: тут нічого не зберігається і не надсилається.",
    "view.placeholder": "Тимчасові зображення: справжні переклади буде додано перед випуском.",
    "view.error": "Не вдалося завантажити цей приклад. Спробуйте ще раз.",
    "pop.title": "Це приклад",
    "pop.text": "Приклади не можна редагувати. У ваших власних проєктах можна змінити кожне поле тексту: переклад, верстку тексту, його розмір і положення.",
    "pop.own": "Перекладіть свої сторінки →",
    "pop.ok": "ОК",
    "info.h": "Джерела та ліцензія",
    "info.work": "Твір",
    "info.by": "Автор",
    "info.published": "Опубліковано",
    "info.licence": "Ліцензія",
    "info.pd": "Суспільне надбання",
    "info.cc": "CC BY 4.0",
    "info.permission": "Використано з письмового дозволу правовласника",
    "info.own": "Власний твір Willtoon, усі права захищено",
    "info.holder": "Правовласник",
    "info.scope": "Дозволене використання",
    "info.basis": "Чому це можна використовувати вільно",
    "info.source": "Джерело",
    "info.pages": "Сторінки",
    "info.changes": "Зміни",
    "info.made": "Як це зроблено",
    "info.fixes": "Виправлень у редакторі (текст, верстка, очищення): {n}",
    "info.noFixes": "Без виправлень: власний результат застосунку",
    "say.old.line": "«{title}», {issue} ({by}, квітень 1946), сценарій: {script}, малюнок: {art}. Суспільне надбання (США, авторське право не продовжено). Перекладено й заново зверстано у Willtoon; внесено зміни.",
    "say.old.published": "{issue}, дата на обкладинці: квітень 1946",
    "say.old.us": "США: опубліковано 1946 року з повідомленням про авторське право; авторське право не було продовжено у 1973–74 роках (Catalog of Copyright Entries; перевірка {source}; запис про періодичне видання в Online Books Page).",
    "say.old.names": "Авторів історії зазначено так само, як на {source}.",
    "say.changes": "Текст перекладено й заново зверстано у Willtoon; малюнок змінено лише там, де замінено текст.",
    "say.how": "Перекладено й зверстано у Willtoon, потім перевірено й виправлено в його редакторі",
    "say.ja.line": "{work}. Суспільне надбання. Джерело: {source}. Перекладено й заново зверстано у Willtoon; внесено зміни.",
    "say.ja.japan": "Японія: останній з авторів помер 1967 року; строк охорони закінчився 2017-12-31, а продовження 2018 року не відновлює охорони творів, строк яких уже сплив. National Diet Library позначила твір як PDM.",
    "say.ja.us": "США: опубліковано 1926 року; відновлений строк охорони закінчився 2021-12-31.",
    "say.ja.korea": "Корея: іноземний твір, строк охорони якого закінчився в країні його походження, не отримує корейського строку охорони (Закон про авторське право, ст. 3(4)).",
    "say.ja.changes": "Текст перекладено й заново зверстано у Willtoon; малюнок змінено лише там, де замінено текст. Не схвалено National Diet Library.",
    "say.own.line": "{work} · {holder} · Власний твір Willtoon. Усі права захищено.",
    "say.own.published": "2026, уперше опубліковано як цей приклад",
    "say.own.scope": "усі права захищено; додано лише як приклад цього застосунку",
    "say.own.changes": "Корейські сторінки — оригінал; англійські та японські сторінки — його переклади, зверстані в тих самих бульбашках.",
    "say.own.how": "Наш власний твір: історія та персонажі — {name}",
    "say.role.script": "сценарій",
    "say.role.inks": "олівець і туш",
    "say.role.story": "сюжет",
    "say.role.art": "малюнок",
    "say.role.both": "сюжет і малюнок",
    "say.page": "Сторінка {n}",
    "say.pageShort": "с. {n}",
    "say.pageFrame": "с. {n} (кадр {f})",
  },
  vi: {
    /* hosted */
    "strip.h": "Xem trên truyện tranh thật",
    "strip.note": "Truyện tranh cũ thuộc phạm vi công cộng được dịch bằng Willtoon, cùng một truyện tranh ngắn do chúng tôi tự sáng tác. Mở một truyện mà không cần đăng nhập.",
    /* /hosted */
    "shelf.h": "Thử một bản mẫu trước",
    /* hosted */
    "shelf.note": "Truyện tranh cũ thuộc phạm vi công cộng được dịch bằng Willtoon, cùng một truyện do chúng tôi tự sáng tác. Chỉ để đọc: không có gì được thêm vào thư viện của bạn.",
    /* /hosted */
    /* oss: "shelf.note": "Truyện tranh cũ thuộc phạm vi công cộng, đã dịch sẵn. Chỉ để đọc: không có gì được thêm vào thư viện của bạn.", */
    "card.name": "Bản mẫu {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} trang",
    "card.open": "Mở bản mẫu {n}: {src} sang {to}, {pages} trang",
    "bar.samples": "Bản mẫu",
    /* hosted */
    "bar.samplesTitle": "Truyện tranh thật để xem (chỉ đọc)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Truyện tranh thật được dịch bằng Willtoon, để xem (chỉ đọc)", */
    "choose.h": "Bản mẫu",
    /* hosted */
    "choose.note": "Truyện tranh cũ thuộc phạm vi công cộng được dịch bằng Willtoon, cùng một truyện tranh ngắn do chúng tôi tự sáng tác. Mỗi truyện mở ra như một dự án mà bạn có thể xem nhưng không thể thay đổi.",
    /* /hosted */
    /* oss: "choose.note": "Truyện tranh thật được dịch bằng Willtoon. Mỗi truyện mở ra như một dự án mà bạn có thể xem nhưng không thể thay đổi.", */
    "view.label": "Bản mẫu {n}",
    "view.close": "Đóng",
    "view.closeSample": "✕ Đóng bản mẫu",
    "view.other": "Các bản mẫu khác",
    "view.info": "Nguồn và giấy phép",
    "view.readonly": "Bản mẫu chỉ để đọc: ở đây không có gì được lưu hay gửi đi.",
    "view.placeholder": "Ảnh tạm thay thế: bản dịch thật sẽ được thêm trước khi ra mắt.",
    "view.error": "Không tải được bản mẫu này. Hãy thử lại.",
    "pop.title": "Đây là bản mẫu",
    "pop.text": "Bản mẫu không thể chỉnh sửa. Trong dự án của chính bạn, bạn có thể thay đổi mọi khung chữ: bản dịch, phần xếp chữ, kích thước và vị trí của nó.",
    "pop.own": "Dịch các trang của chính bạn →",
    "pop.ok": "OK",
    "info.h": "Nguồn và giấy phép",
    "info.work": "Tác phẩm",
    "info.by": "Tác giả",
    "info.published": "Xuất bản",
    "info.licence": "Giấy phép",
    "info.pd": "Phạm vi công cộng",
    "info.cc": "CC BY 4.0",
    "info.permission": "Được dùng với sự cho phép bằng văn bản của chủ sở hữu quyền",
    "info.own": "Tác phẩm riêng của Willtoon, bảo lưu mọi quyền",
    "info.holder": "Chủ sở hữu quyền",
    "info.scope": "Cách dùng được phép",
    "info.basis": "Vì sao được dùng tự do",
    "info.source": "Nguồn",
    "info.pages": "Các trang",
    "info.changes": "Thay đổi",
    "info.made": "Được làm như thế nào",
    "info.fixes": "{n} lần sửa trong trình chỉnh sửa (lời dịch, xếp chữ, dọn nền)",
    "info.noFixes": "Không có chỗ sửa nào: đây là kết quả của chính ứng dụng",
    "say.old.line": "\"{title}\", {issue} ({by}, tháng 4 năm 1946), kịch bản: {script}, vẽ: {art}. Phạm vi công cộng (Hoa Kỳ, bản quyền không được gia hạn). Được dịch và xếp chữ lại bằng Willtoon; đã có thay đổi.",
    "say.old.published": "{issue}, ngày trên bìa: tháng 4 năm 1946",
    "say.old.us": "Hoa Kỳ: xuất bản năm 1946 có kèm thông báo bản quyền; bản quyền không được gia hạn trong giai đoạn 1973–74 (Catalog of Copyright Entries; kết quả xem xét của {source}; mục ấn phẩm định kỳ của Online Books Page).",
    "say.old.names": "Tên các tác giả của truyện được ghi như trên {source}.",
    "say.changes": "Chữ được dịch và xếp lại bằng Willtoon; hình chỉ thay đổi ở những chỗ chữ được thay.",
    "say.how": "Được dịch và xếp chữ bằng Willtoon, sau đó kiểm tra và sửa trong trình chỉnh sửa của Willtoon",
    "say.ja.line": "{work}. Phạm vi công cộng. Nguồn: {source}. Được dịch và xếp chữ lại bằng Willtoon; đã có thay đổi.",
    "say.ja.japan": "Nhật Bản: tác giả cuối cùng mất năm 1967; thời hạn bảo hộ kết thúc ngày 2017-12-31 và việc kéo dài thời hạn năm 2018 không khôi phục tác phẩm nào đã hết hạn. Được National Diet Library đánh dấu PDM.",
    "say.ja.us": "Hoa Kỳ: xuất bản năm 1926; thời hạn bảo hộ được khôi phục kết thúc ngày 2021-12-31.",
    "say.ja.korea": "Hàn Quốc: tác phẩm nước ngoài đã hết thời hạn bảo hộ ở nước xuất xứ thì không có thời hạn bảo hộ của Hàn Quốc (Luật Bản quyền, điều 3(4)).",
    "say.ja.changes": "Chữ được dịch và xếp lại bằng Willtoon; hình chỉ thay đổi ở những chỗ chữ được thay. Không được National Diet Library bảo trợ.",
    "say.own.line": "{work} · {holder} · Tác phẩm riêng của Willtoon. Bảo lưu mọi quyền.",
    "say.own.published": "2026, xuất bản lần đầu dưới dạng bản mẫu này",
    "say.own.scope": "bảo lưu mọi quyền; chỉ được đưa vào làm bản mẫu của ứng dụng này",
    "say.own.changes": "Các trang tiếng Hàn là bản gốc; các trang tiếng Anh và tiếng Nhật là bản dịch của bản gốc đó, xếp chữ trong cùng những bong bóng thoại.",
    "say.own.how": "Tác phẩm của chính chúng tôi: cốt truyện và nhân vật của {name}",
    "say.role.script": "kịch bản",
    "say.role.inks": "vẽ chì và đi mực",
    "say.role.story": "cốt truyện",
    "say.role.art": "vẽ",
    "say.role.both": "cốt truyện và vẽ",
    "say.page": "Trang {n}",
    "say.pageShort": "tr. {n}",
    "say.pageFrame": "tr. {n} (ảnh {f})",
  },
  "zh-hans": {
    /* hosted */
    "strip.h": "在真实漫画上看看",
    "strip.note": "用 Willtoon 翻译的公有领域老漫画，以及我们原创的一部短篇漫画。无需登录即可打开。",
    /* /hosted */
    "shelf.h": "先试试示例",
    /* hosted */
    "shelf.note": "用 Willtoon 翻译的公有领域老漫画，以及一部我们的原创作品。只读：不会向你的库里添加任何内容。",
    /* /hosted */
    /* oss: "shelf.note": "公有领域的老漫画，已翻译好。只读：不会向你的库里添加任何内容。", */
    "card.name": "示例 {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} 页",
    "card.open": "打开示例 {n}：{src}译为{to}，共 {pages} 页",
    "bar.samples": "示例",
    /* hosted */
    "bar.samplesTitle": "真实漫画，仅供查看（只读）",
    /* /hosted */
    /* oss: "bar.samplesTitle": "用 Willtoon 翻译的真实漫画，仅供查看（只读）", */
    "choose.h": "示例",
    /* hosted */
    "choose.note": "用 Willtoon 翻译的公有领域老漫画，以及我们原创的一部短篇漫画。每一部都作为项目打开，可以查看但不能修改。",
    /* /hosted */
    /* oss: "choose.note": "用 Willtoon 翻译的真实漫画。每一部都作为项目打开，可以查看但不能修改。", */
    "view.label": "示例 {n}",
    "view.close": "关闭",
    "view.closeSample": "✕ 关闭示例",
    "view.other": "其他示例",
    "view.info": "来源与许可",
    "view.readonly": "这是只读示例：此处不会保存或发送任何内容。",
    "view.placeholder": "占位图片：正式发布前会补上真实译文。",
    "view.error": "无法加载这个示例。请重试。",
    "pop.title": "这是示例",
    "pop.text": "示例无法编辑。在你自己的项目里，可以修改每个文本框：译文、嵌字、大小和位置。",
    "pop.own": "翻译你自己的页面 →",
    "pop.ok": "确定",
    "info.h": "来源与许可",
    "info.work": "作品",
    "info.by": "作者",
    "info.published": "发表",
    "info.licence": "许可",
    "info.pd": "公有领域",
    "info.cc": "CC BY 4.0",
    "info.permission": "经权利人书面许可使用",
    "info.own": "Willtoon 原创作品，保留所有权利",
    "info.holder": "权利人",
    "info.scope": "允许的用途",
    "info.basis": "为何可以自由使用",
    "info.source": "来源",
    "info.pages": "页面",
    "info.changes": "改动",
    "info.made": "制作方式",
    "info.fixes": "在编辑器中做了 {n} 处修改（措辞、嵌字、清理）",
    "info.noFixes": "没有修改：应用的原始结果",
    "say.old.line": "《{title}》，{issue}（{by}，1946年4月），脚本：{script}，作画：{art}。公有领域（美国，版权未续期）。用 Willtoon 翻译并重新嵌字；有改动。",
    "say.old.published": "{issue}，封面日期：1946年4月",
    "say.old.us": "美国：1946年出版，附有版权声明；版权未在1973–74年续期（Catalog of Copyright Entries；{source} 的审核；Online Books Page 的期刊记录）。",
    "say.old.names": "故事作者的姓名按 {source} 上的写法列出。",
    "say.changes": "文字用 Willtoon 翻译并重新嵌字；图画只在替换了文字的地方有改动。",
    "say.how": "用 Willtoon 翻译并嵌字，然后在其编辑器中检查和修正",
    "say.ja.line": "{work}。公有领域。来源：{source}。用 Willtoon 翻译并重新嵌字；有改动。",
    "say.ja.japan": "日本：最后一位作者于1967年去世；保护期于2017-12-31届满，2018年的延长不会使已过期的作品恢复保护。由 National Diet Library 标注为 PDM。",
    "say.ja.us": "美国：1926年出版；恢复后的保护期于2021-12-31届满。",
    "say.ja.korea": "韩国：外国作品的保护期在其本国已届满的，不享有韩国的保护期（著作权法第3条第4款）。",
    "say.ja.changes": "文字用 Willtoon 翻译并重新嵌字；图画只在替换了文字的地方有改动。未获 National Diet Library 认可。",
    "say.own.line": "{work} · {holder} · Willtoon 原创作品。保留所有权利。",
    "say.own.published": "2026年，作为本示例首次发表",
    "say.own.scope": "保留所有权利；仅作为本应用的示例收录",
    "say.own.changes": "韩文页面是原作；英文和日文页面是其译本，文字嵌在相同的气泡中。",
    "say.own.how": "我们的原创作品：故事与角色出自 {name}",
    "say.role.script": "脚本",
    "say.role.inks": "铅笔稿与墨线",
    "say.role.story": "故事",
    "say.role.art": "作画",
    "say.role.both": "故事与作画",
    "say.page": "第 {n} 页",
    "say.pageShort": "第 {n} 页",
    "say.pageFrame": "第 {n} 页（图像 {f}）",
  },
  "zh-hant": {
    /* hosted */
    "strip.h": "在真實漫畫上看看",
    "strip.note": "用 Willtoon 翻譯的公共領域老漫畫，以及我們原創的一部短篇漫畫。不必登入即可開啟。",
    /* /hosted */
    "shelf.h": "先試試範例",
    /* hosted */
    "shelf.note": "用 Willtoon 翻譯的公共領域老漫畫，以及一部我們的原創作品。唯讀：不會在你的媒體庫新增任何內容。",
    /* /hosted */
    /* oss: "shelf.note": "公共領域的老漫畫，已翻譯好。唯讀：不會在你的媒體庫新增任何內容。", */
    "card.name": "範例 {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n} 頁",
    "card.open": "開啟範例 {n}：{src}譯為{to}，共 {pages} 頁",
    "bar.samples": "範例",
    /* hosted */
    "bar.samplesTitle": "真實漫畫，僅供檢視（唯讀）",
    /* /hosted */
    /* oss: "bar.samplesTitle": "用 Willtoon 翻譯的真實漫畫，僅供檢視（唯讀）", */
    "choose.h": "範例",
    /* hosted */
    "choose.note": "用 Willtoon 翻譯的公共領域老漫畫，以及我們原創的一部短篇漫畫。每一部都以專案開啟，可以檢視但無法修改。",
    /* /hosted */
    /* oss: "choose.note": "用 Willtoon 翻譯的真實漫畫。每一部都以專案開啟，可以檢視但無法修改。", */
    "view.label": "範例 {n}",
    "view.close": "關閉",
    "view.closeSample": "✕ 關閉範例",
    "view.other": "其他範例",
    "view.info": "來源與授權",
    "view.readonly": "這是唯讀範例：這裡不會儲存或傳送任何內容。",
    "view.placeholder": "預留位置圖片：正式發布前會補上真實譯文。",
    "view.error": "無法載入這個範例。請重試。",
    "pop.title": "這是範例",
    "pop.text": "範例無法編輯。在你自己的專案裡，可以修改每個文字框：譯文、嵌字、大小與位置。",
    "pop.own": "翻譯你自己的頁面 →",
    "pop.ok": "確定",
    "info.h": "來源與授權",
    "info.work": "作品",
    "info.by": "作者",
    "info.published": "發表",
    "info.licence": "授權",
    "info.pd": "公共領域",
    "info.cc": "CC BY 4.0",
    "info.permission": "經權利人書面許可使用",
    "info.own": "Willtoon 原創作品，保留所有權利",
    "info.holder": "權利人",
    "info.scope": "允許的用途",
    "info.basis": "為何可自由使用",
    "info.source": "來源",
    "info.pages": "頁面",
    "info.changes": "變更",
    "info.made": "製作方式",
    "info.fixes": "在編輯器中做了 {n} 處修改（用詞、嵌字、清理）",
    "info.noFixes": "沒有修改：完全是應用程式的原始結果",
    "say.old.line": "《{title}》，{issue}（{by}，1946年4月），腳本：{script}，作畫：{art}。公共領域（美國，著作權未續期）。用 Willtoon 翻譯並重新嵌字；有更動。",
    "say.old.published": "{issue}，封面日期：1946年4月",
    "say.old.us": "美國：1946年出版，附有著作權標示；著作權未在1973–74年續期（Catalog of Copyright Entries；{source} 的審核；Online Books Page 的期刊紀錄）。",
    "say.old.names": "故事作者的姓名依 {source} 上的寫法列出。",
    "say.changes": "文字用 Willtoon 翻譯並重新嵌字；圖畫只在替換了文字的地方有更動。",
    "say.how": "用 Willtoon 翻譯並嵌字，然後在其編輯器中檢查和修正",
    "say.ja.line": "{work}。公共領域。來源：{source}。用 Willtoon 翻譯並重新嵌字；有更動。",
    "say.ja.japan": "日本：最後一位作者於1967年過世；保護期間於2017-12-31屆滿，2018年的延長不會使已過期的作品恢復保護。由 National Diet Library 標示為 PDM。",
    "say.ja.us": "美國：1926年出版；恢復後的保護期間於2021-12-31屆滿。",
    "say.ja.korea": "韓國：外國作品的保護期間在其本國已屆滿者，不享有韓國的保護期間（著作權法第3條第4項）。",
    "say.ja.changes": "文字用 Willtoon 翻譯並重新嵌字；圖畫只在替換了文字的地方有更動。未獲 National Diet Library 認可。",
    "say.own.line": "{work} · {holder} · Willtoon 原創作品。保留所有權利。",
    "say.own.published": "2026年，作為本範例首次發表",
    "say.own.scope": "保留所有權利；僅作為本應用程式的範例收錄",
    "say.own.changes": "韓文頁面是原作；英文和日文頁面是其譯本，文字嵌在相同的氣泡中。",
    "say.own.how": "我們的原創作品：故事與角色出自 {name}",
    "say.role.script": "腳本",
    "say.role.inks": "鉛筆稿與墨線",
    "say.role.story": "故事",
    "say.role.art": "作畫",
    "say.role.both": "故事與作畫",
    "say.page": "第 {n} 頁",
    "say.pageShort": "第 {n} 頁",
    "say.pageFrame": "第 {n} 頁（影像 {f}）",
  },
  ja: {
    /* hosted */
    "strip.h": "実際のマンガで見る",
    "strip.note": "パブリックドメインの古いマンガを Willtoon で翻訳したものと、Willtoon オリジナルの短いマンガです。ログインなしで開けます。",
    /* /hosted */
    "shelf.h": "まずサンプルを試す",
    /* hosted */
    "shelf.note": "パブリックドメインの古いマンガを Willtoon で翻訳したものと、Willtoon オリジナルのマンガです。閲覧専用で、ライブラリには何も追加されません。",
    /* /hosted */
    /* oss: "shelf.note": "パブリックドメインの古いマンガを翻訳したものです。閲覧専用で、ライブラリには何も追加されません。", */
    "card.name": "サンプル {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n}ページ",
    "card.open": "サンプル {n} を開く：{src}から{to}へ、{pages}ページ",
    "bar.samples": "サンプル",
    /* hosted */
    "bar.samplesTitle": "実際のマンガを見られます（閲覧専用）",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Willtoon で翻訳した実際のマンガを見られます（閲覧専用）", */
    "choose.h": "サンプル",
    /* hosted */
    "choose.note": "パブリックドメインの古いマンガを Willtoon で翻訳したものと、Willtoon オリジナルの短いマンガです。それぞれプロジェクトとして開き、見ることはできますが変更はできません。",
    /* /hosted */
    /* oss: "choose.note": "Willtoon で翻訳した実際のマンガです。それぞれプロジェクトとして開き、見ることはできますが変更はできません。", */
    "view.label": "サンプル {n}",
    "view.close": "閉じる",
    "view.closeSample": "✕ サンプルを閉じる",
    "view.other": "ほかのサンプル",
    "view.info": "出典とライセンス",
    "view.readonly": "閲覧専用のサンプルです。ここでは何も保存・送信されません。",
    "view.placeholder": "仮の画像です。実際の翻訳は公開前に追加します。",
    "view.error": "このサンプルを読み込めませんでした。もう一度お試しください。",
    "pop.title": "これはサンプルです",
    "pop.text": "サンプルは編集できません。自分のプロジェクトでは、すべてのテキスト枠で翻訳、写植、大きさ、位置を変更できます。",
    "pop.own": "自分のページを翻訳する →",
    "pop.ok": "OK",
    "info.h": "出典とライセンス",
    "info.work": "作品",
    "info.by": "作者",
    "info.published": "発表",
    "info.licence": "ライセンス",
    "info.pd": "パブリックドメイン",
    "info.cc": "CC BY 4.0",
    "info.permission": "権利者の書面による許可を得て使用",
    "info.own": "Willtoon のオリジナル作品（無断転載禁止）",
    "info.holder": "権利者",
    "info.scope": "許可された用途",
    "info.basis": "自由に使える理由",
    "info.source": "出典",
    "info.pages": "ページ",
    "info.changes": "変更点",
    "info.made": "作成方法",
    "info.fixes": "エディターで {n} 件修正（文言・写植・クリーンアップ）",
    "info.noFixes": "修正なし（アプリの結果そのまま）",
    "say.old.line": "「{title}」、{issue}（{by}、1946年4月）、脚本：{script}、作画：{art}。パブリックドメイン（米国、著作権の更新なし）。Willtoon で翻訳し、写植し直しています。変更あり。",
    "say.old.published": "{issue}、表紙の日付は1946年4月",
    "say.old.us": "米国：1946年に著作権表示付きで発行。著作権は1973–74年に更新されていません（Catalog of Copyright Entries、{source} の審査、Online Books Page の逐次刊行物の記録）。",
    "say.old.names": "この話の作者名は {source} の記載のとおりです。",
    "say.changes": "テキストは Willtoon で翻訳し、写植し直しています。絵を変更したのは、テキストを置き換えた部分だけです。",
    "say.how": "Willtoon で翻訳・写植し、そのエディターで確認・修正",
    "say.ja.line": "{work}。パブリックドメイン。出典：{source}。Willtoon で翻訳し、写植し直しています。変更あり。",
    "say.ja.japan": "日本：最後の作者は1967年に死去。保護期間は2017-12-31に満了し、2018年の延長によって満了済みの作品の保護が復活することはありません。国立国会図書館による PDM の表示があります。",
    "say.ja.us": "米国：1926年発行。回復された保護期間は2021-12-31に満了しました。",
    "say.ja.korea": "韓国：本国で保護期間が満了した外国の著作物には、韓国の保護期間は与えられません（著作権法 第3条第4項）。",
    "say.ja.changes": "テキストは Willtoon で翻訳し、写植し直しています。絵を変更したのは、テキストを置き換えた部分だけです。国立国会図書館の承認を受けたものではありません。",
    "say.own.line": "{work} · {holder} · Willtoon のオリジナル作品。すべての権利を留保します。",
    "say.own.published": "2026年、このサンプルとして初めて発表",
    "say.own.scope": "すべての権利を留保。このアプリのサンプルとしてのみ収録",
    "say.own.changes": "韓国語のページが原作です。英語と日本語のページはその翻訳で、同じ吹き出しに写植しています。",
    "say.own.how": "Willtoon のオリジナル作品：ストーリーとキャラクターは {name}",
    "say.role.script": "脚本",
    "say.role.inks": "下描きとペン入れ",
    "say.role.story": "ストーリー",
    "say.role.art": "作画",
    "say.role.both": "ストーリーと作画",
    "say.page": "{n}ページ",
    "say.pageShort": "{n}ページ",
    "say.pageFrame": "{n}ページ（コマ {f}）",
  },
  ko: {
    /* hosted */
    "strip.h": "실제 만화로 보기",
    "strip.note": "퍼블릭 도메인의 오래된 만화를 Willtoon으로 번역한 것과, 저희가 직접 만든 짧은 만화예요. 로그인 없이 열어 볼 수 있어요.",
    /* /hosted */
    "shelf.h": "먼저 샘플로 해 보기",
    /* hosted */
    "shelf.note": "퍼블릭 도메인의 오래된 만화를 Willtoon으로 번역한 것과, 저희가 직접 만든 만화 한 편이에요. 읽기 전용이라 서재에는 아무것도 추가되지 않아요.",
    /* /hosted */
    /* oss: "shelf.note": "이미 번역된 퍼블릭 도메인의 오래된 만화예요. 읽기 전용이라 서재에는 아무것도 추가되지 않아요.", */
    "card.name": "샘플 {n}",
    "card.langs": "{src} → {to}",
    "card.pages": "{n}페이지",
    "card.open": "샘플 {n} 열기: {src} → {to}, {pages}페이지",
    "bar.samples": "샘플",
    /* hosted */
    "bar.samplesTitle": "실제 만화를 볼 수 있어요 (읽기 전용)",
    /* /hosted */
    /* oss: "bar.samplesTitle": "Willtoon으로 번역한 실제 만화를 볼 수 있어요 (읽기 전용)", */
    "choose.h": "샘플",
    /* hosted */
    "choose.note": "퍼블릭 도메인의 오래된 만화를 Willtoon으로 번역한 것과, 저희가 직접 만든 짧은 만화예요. 각각 프로젝트로 열리며, 볼 수는 있지만 수정할 수는 없어요.",
    /* /hosted */
    /* oss: "choose.note": "Willtoon으로 번역한 실제 만화예요. 각각 프로젝트로 열리며, 볼 수는 있지만 수정할 수는 없어요.", */
    "view.label": "샘플 {n}",
    "view.close": "닫기",
    "view.closeSample": "✕ 샘플 닫기",
    "view.other": "다른 샘플",
    "view.info": "출처와 라이선스",
    "view.readonly": "읽기 전용 샘플이에요. 여기서는 아무것도 저장하거나 보내지 않아요.",
    "view.placeholder": "임시 그림이에요. 실제 번역은 출시 전에 넣을 거예요.",
    "view.error": "이 샘플을 불러오지 못했어요. 다시 시도해 보세요.",
    "pop.title": "이건 샘플이에요",
    "pop.text": "샘플은 편집할 수 없어요. 내 프로젝트에서는 모든 텍스트 상자의 번역, 식자, 크기와 위치를 바꿀 수 있어요.",
    "pop.own": "내 페이지 번역해 보기 →",
    "pop.ok": "확인",
    "info.h": "출처와 라이선스",
    "info.work": "작품",
    "info.by": "작가",
    "info.published": "발표",
    "info.licence": "라이선스",
    "info.pd": "퍼블릭 도메인",
    "info.cc": "CC BY 4.0",
    "info.permission": "권리자의 서면 허락을 받아 사용",
    "info.own": "Willtoon 자체 제작 작품, 모든 권리 보유",
    "info.holder": "권리자",
    "info.scope": "허용된 사용",
    "info.basis": "자유롭게 쓸 수 있는 이유",
    "info.source": "출처",
    "info.pages": "페이지",
    "info.changes": "바뀐 점",
    "info.made": "만든 방법",
    "info.fixes": "편집기에서 {n}건 고쳤어요 (문구, 식자, 클린업)",
    "info.noFixes": "고친 곳 없음: 앱이 낸 결과 그대로",
    "say.old.line": "\"{title}\", {issue} ({by}, 1946년 4월), 각본: {script}, 작화: {art}. 퍼블릭 도메인 (미국, 저작권 갱신 안 됨). Willtoon으로 번역하고 다시 식자했어요. 바뀐 곳이 있어요.",
    "say.old.published": "{issue}, 표지 날짜 1946년 4월",
    "say.old.us": "미국: 1946년에 저작권 표시를 달고 출판되었고, 저작권은 1973–74년에 갱신되지 않았어요 (Catalog of Copyright Entries, {source}의 검토, Online Books Page의 연속간행물 기록).",
    "say.old.names": "이 이야기의 작가 이름은 {source}에 적힌 대로예요.",
    "say.changes": "텍스트는 Willtoon으로 번역하고 다시 식자했어요. 그림은 텍스트를 바꾼 곳만 달라졌어요.",
    "say.how": "Willtoon으로 번역하고 식자한 뒤, Willtoon의 편집기에서 확인하고 고침",
    "say.ja.line": "{work}. 퍼블릭 도메인. 출처: {source}. Willtoon으로 번역하고 다시 식자했어요. 바뀐 곳이 있어요.",
    "say.ja.japan": "일본: 마지막 작가가 1967년에 세상을 떠났어요. 보호 기간은 2017-12-31에 끝났고, 2018년의 연장은 이미 만료된 작품을 되살리지 않아요. National Diet Library가 PDM으로 표시했어요.",
    "say.ja.us": "미국: 1926년에 출판되었고, 회복된 보호 기간은 2021-12-31에 끝났어요.",
    "say.ja.korea": "한국: 본국에서 보호 기간이 끝난 외국 저작물에는 한국의 보호 기간이 주어지지 않아요 (저작권법 제3조 제4항).",
    "say.ja.changes": "텍스트는 Willtoon으로 번역하고 다시 식자했어요. 그림은 텍스트를 바꾼 곳만 달라졌어요. National Diet Library의 승인을 받은 것은 아니에요.",
    "say.own.line": "{work} · {holder} · Willtoon 자체 제작 작품. 모든 권리 보유.",
    "say.own.published": "2026년, 이 샘플로 처음 발표",
    "say.own.scope": "모든 권리 보유. 이 앱의 샘플로만 수록",
    "say.own.changes": "한국어 페이지가 원본이에요. 영어와 일본어 페이지는 그 번역이고, 같은 말풍선 안에 식자했어요.",
    "say.own.how": "저희가 직접 만든 작품: 이야기와 캐릭터는 {name}",
    "say.role.script": "각본",
    "say.role.inks": "밑그림과 펜선",
    "say.role.story": "이야기",
    "say.role.art": "작화",
    "say.role.both": "이야기와 작화",
    "say.page": "{n}페이지",
    "say.pageShort": "{n}페이지",
    "say.pageFrame": "{n}페이지 (이미지 {f})",
  },
};
/** The language of these words: the page's (web/i18n.js), else <html lang>, else English. */
function scLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("SHOWCASE_I18N", SHOWCASE_I18N);
  const h = String(document.documentElement.lang || "");
  return SHOWCASE_I18N[h] ? h : "en";
}
/** sct("card.name", {n}) in the page's language; English, then the key itself, when a word is missing. */
function sct(key, vars) {
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("SHOWCASE_I18N", SHOWCASE_I18N, scLang(), key) : undefined)
    ?? SHOWCASE_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
/** A sentence of a sample's own file (meta.json, English) in the page's language: the "say.…" word whose English reads exactly
 * the same, its {…} (names, titles, publishers: never translated) taken from the sentence itself. A sentence no word reads
 * like, or a language without the word: the English as it is, never the words of another sentence. */
let SC_SAY = null;
function scSay(text) {
  const s = String(text ?? "");
  SC_SAY ??= Object.entries(SHOWCASE_I18N.en).filter(([k]) => k.startsWith("say.")).map(([k, en]) => [k, new RegExp("^"
    + en.split(/\{(\w+)\}/).map((x, i) => (i % 2 ? `(?<${x}>${x === "n" || x === "f" ? "\\d+" : ".+"})` : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("") + "$")]);
  for (const [k, re] of SC_SAY) { const m = re.exec(s); if (m) return sct(k, m.groups); }
  return s;
}
;
// /static/showcase.js
// SPDX-License-Identifier: AGPL-3.0-only
// 📚 Samples: real comics translated with Willtoon, opened in the app's own project screen as read-only projects: the
// same as a project of your own (its pages, the reader mode, the boxes with the translation and the lettering, the
// lines), only not editable. The cards: the hosted page's strip, the landing pages (?sample=n), your own PC's shelf under
// an empty library and Samples in the bottom bar (a chooser of every sample).
// The data: web/showcase/index.json (the samples; its ids are the only ones this page opens), web/showcase/<id>/meta.json
// (the pages, their sources and licence), lines/<lang>.json (each line: page, number, box, original, translation) and the
// pictures src/NNN.webp, out/<lang>/NNN.webp (tools/showcase_pack.py writes them; tests/test_showcase.py checks them).
// A sample is a project object built here from those files (scJob): projects.js shows it as any project (mgSampleShow), its
// pictures come from /static/showcase/ or the second host of <meta name="willtoon-media"> (mgUrl, scPicBase), and it is
// never in the list, ⏳ Now or a history. While one is open:
//  - ONE guard (scGuard*, the capture phase of the window, before every handler of the page) stops every action of the
//    project screen that is not on the list of those that only look (SC_LOOK): a click, a key, typing, pasting, a drag. It
//    shows the pop-up "This is a sample" next to what was clicked; a box is chosen first, as the editor chooses it. ✎ Edit
//    mode opens and closes (a look); in it a box's click, Enter or Space only looks: it chooses its line (web/reader.js
//    edPick), never a pop-up; a press on a box still starts no drag, and typing in a line still shows the pop-up.
//  - nothing of it is asked from the server: app.js api() refuses every path that names a sample, so a missed path
//    cannot send anything (the person's own requests go on).
// Every word from the data is set as text (textContent / attributes, or esc() in the project screen's own markup); a link
// from the data is kept only when it is https; the files are read only from /static/showcase/ (same origin, no credentials;
// the pictures alone may come from the second host, web/sample_boot.js).
"use strict";
const SC = { base: "/static/showcase/", index: null, ready: null, meta: {}, lines: {}, on: null, back: null, pop: null,
  boot: null, booted: false, opening: 0, refused: 0 };
// a sample = one folder (its pictures and lines, "s3") translated into ONE language ("s3-ko"): its target never follows
// the page's language (two samples share a folder's files; nothing is copied)
const SC_DIR = /^s[1-9][0-9]{0,2}$/;
const SC_ID = /^s[1-9][0-9]{0,2}-[a-z]{2}(?:-[a-z]{4})?$/;
const SC_LANG = /^[a-z]{2}(?:-[a-z]{4})?$/;
const SC_TEXT_MAX = 4000;   // a line's original or translation, in characters
// the data's sizes (tools/showcase_pack.py keeps to them; a bigger file or page is refused, the sample then does not open
// or shows no boxes): a page's width or height in pixels, the lines of one lines file, one data file in bytes
const SC_SIDE_MAX = 8000, SC_LINES_MAX = 4000, SC_JSON_MAX = 2 * 1024 * 1024;
const SC_MARKS = ["keep", "art", "low"];   // a line's marks in lines/<lang>.json (true or absent)
// the licence kinds a sample may have: public domain, CC BY 4.0, the holder's written permission, our own work (all rights
// reserved, shown only as a sample); any other kind and the sample does not open
const SC_KINDS = ["pd", "cc-by-4.0", "permission", "own"];

function scEl(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const scHttps = (u) => typeof u === "string" && /^https:\/\/[^\s"<>]+$/.test(u);
const scLangName = (c) => (typeof tHas === "function" && tHas("lang." + c) ? t("lang." + c) : c.toUpperCase());
const scPair = (s) => sct("card.langs", { src: scLangName(s.src), to: scLangName(s.lang) });   // "English → Korean"
const scSignedOut = () => document.body.classList.contains("signed-out");

// ---------------------------------------------------------------- the data
/** the answer for a file the page's <head> already asked for (web/sample_boot.js: a link to a sample), taken once; null
 * when there is none or it failed (then it is asked again here) */
async function scEarly(rel) {
  const f = window.SC_EARLY?.files;
  if (!f || !Object.hasOwn(f, rel)) return null;
  const p = f[rel];
  delete f[rel];
  try { return await p; } catch (e) { return null; }
}
async function scGet(rel) {
  const r = (await scEarly(rel)) || await fetch(SC.base + rel, { credentials: "omit", redirect: "error" });
  if (!r.ok) throw new Error(rel + ": " + r.status);
  // read up to SC_JSON_MAX bytes: a bigger file is refused before it is parsed (also one that does not say its length)
  const big = () => new Error(rel + ": over " + SC_JSON_MAX + " bytes");
  if (Number(r.headers.get("content-length")) > SC_JSON_MAX) throw big();
  const rd = r.body.getReader(), parts = [];
  for (let n = 0; ;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.byteLength;
    if (n > SC_JSON_MAX) { rd.cancel().catch(() => {}); throw big(); }
    parts.push(value);
  }
  return JSON.parse(await new Blob(parts).text());
}
/** index.json -> the samples whose every field has the expected shape (anything else, or an id seen before, is left out):
 * {id: "s3-ko", dir: "s3", src, dst: the one target, rtl, pages}; `pos` = the place in the list, the number people see
 * ("Sample 1"), so no number looks missing */
function scCheckIndex(j) {
  if (!j || j.v !== 2 || !Array.isArray(j.samples)) return [];
  const seen = new Set();
  return j.samples.filter((s) => s && SC_ID.test(s.id) && SC_DIR.test(s.dir) && SC_LANG.test(s.src) && SC_LANG.test(s.dst)
    && s.dst !== s.src && s.id === s.dir + "-" + s.dst && typeof s.rtl === "boolean"
    && Number.isInteger(s.pages) && s.pages > 0 && s.pages <= 200 && !seen.has(s.id) && seen.add(s.id))
    .map((s, i) => ({ id: s.id, dir: s.dir, src: s.src, lang: s.dst, rtl: s.rtl, pages: s.pages, pos: i + 1 }));
}
/** a folder's meta.json for an index entry: the same folder, source language and page count, the entry's target among its
 * languages, every page with its size (at most SC_SIDE_MAX) */
function scCheckMeta(s, m) {
  return !!m && m.v === 1 && m.id === s.dir && m.src === s.src && Array.isArray(m.langs) && m.langs.includes(s.lang)
    && Array.isArray(m.pages) && m.pages.length === s.pages
    && m.pages.every((p) => p && Number.isInteger(p.w) && Number.isInteger(p.h) && p.w > 0 && p.h > 0 && p.w <= SC_SIDE_MAX && p.h <= SC_SIDE_MAX)
    && !!m.licence && SC_KINDS.includes(m.licence.kind);
}
/** lines/<lang>.json: at most SC_LINES_MAX lines, every line on a page of the sample, its number once per page, its box
 * inside the page, its words plain strings of a sane length, its marks (keep: kept as in the original, art: text on the
 * art the project leaves, low: a piece the reader was unsure of) true or absent, its kind "sfx" or absent; anything else
 * and the whole file is refused (the sample then shows no boxes). Every line of a page is there, the kept ones too, so
 * its numbers are 1..n as in the project (tools/showcase_pack.py and tests/test_showcase.py hold to that). */
function scCheckLines(s, m, lang, j) {
  if (!j || j.v !== 1 || j.id !== s.dir || j.lang !== lang || !Array.isArray(j.lines) || j.lines.length > SC_LINES_MAX) return null;
  const seen = new Set(), out = [];
  for (const x of j.lines) {
    if (!x || !Number.isInteger(x.p) || x.p < 1 || x.p > m.pages.length || !Number.isInteger(x.n) || x.n < 1 || x.n > 9999) return null;
    const pg = m.pages[x.p - 1], b = x.box;
    if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => Number.isFinite(v)) || b[0] < 0 || b[1] < 0 || b[2] > pg.w
      || b[3] > pg.h || b[2] <= b[0] || b[3] <= b[1]) return null;
    if (typeof x.src !== "string" || typeof x.tr !== "string" || x.src.length > SC_TEXT_MAX || x.tr.length > SC_TEXT_MAX) return null;
    if (!SC_MARKS.every((k) => x[k] === undefined || x[k] === true) || (x.kind !== undefined && x.kind !== "sfx")) return null;
    if (seen.has(x.p + "|" + x.n)) return null;
    seen.add(x.p + "|" + x.n);
    out.push({ p: x.p, n: x.n, box: b.slice(), src: x.src, tr: x.tr, kind: x.kind || "text", keep: !!x.keep, art: !!x.art, low: !!x.low });
  }
  return out;
}
function scLoad() {
  if (!SC.ready) {
    SC.ready = scGet("index.json").then((j) => { SC.index = scCheckIndex(j); }, () => { SC.index = []; })
      .then(() => { scBar(); scStrip(); });
  }
  return SC.ready;
}
const scEntry = (id) => (SC.index || []).find((s) => s.id === id) || null;
async function scMeta(s) {
  if (!SC.meta[s.dir]) {
    try { const m = await scGet(s.dir + "/meta.json"); if (scCheckMeta(s, m)) SC.meta[s.dir] = m; } catch (e) { /* none: the sample does not open */ }
  }
  return SC.meta[s.dir] && scCheckMeta(s, SC.meta[s.dir]) ? SC.meta[s.dir] : null;
}
/** a sample's lines file as read (not checked yet): asked for before the page is ready (scOpen), checked once its meta is in */
const scLinesFile = (s) => scGet(s.dir + "/lines/" + s.lang + ".json");
async function scLines(s, m, file) {
  const lang = s.lang, k = s.dir + "/" + lang;
  if (!(k in SC.lines)) {
    let L = null;
    try { L = scCheckLines(s, m, lang, await (file || scLinesFile(s))); } catch (e) { /* none: no boxes */ }
    SC.lines[k] = L;
  }
  return SC.lines[k] || [];
}
const scPage = (i) => String(i + 1).padStart(3, "0");
/** the sample as a project: the shape projects.js reads (GET /api/projects/{id}), every page lettered, its lines the
 * lines file's, a kept one with its marks as the project has them (the box's kept look, "Kept" in the lines and the card,
 * the reason an own project gives; sound effects as drawn, the option off); its id is no id a server takes ("sample:" is
 * outside both servers' id rules, and app.js api() refuses every path that names a sample anyway) */
function scJob(s, m, L) {
  const lang = s.lang, font = scFont(m, lang);
  const pages = m.pages.map((pg, i) => ({ name: scPage(i), src: scPage(i) + ".webp", done: true, v: 0, w: pg.w, h: pg.h,
    units: L.filter((x) => x.p === i + 1).sort((a, b) => a.n - b.n)
      .map((x) => ({ id: x.n, kind: x.kind, bbox: x.box.slice(), src: x.src, tr: x.tr, keep: x.keep, art: x.art, low: x.low })) }));
  return { id: "sample:" + s.id, sample: { id: s.id, dir: s.dir, lang }, title: scTitle(s, m), state: "done",
    options: font ? { src: s.src, dst: lang, sfx: false, font } : { src: s.src, dst: lang, sfx: false }, reader: { rtl: s.rtl, strip: false }, urls: [], uploads: [], timings: {},
    pages, pages_hidden: [], n_pages: pages.length, n_done: pages.length };
}
/** the project font of a sample in one language: the font its pages are lettered in (meta.json "fonts": {lang: key}) when
 * the target has that font, else "" (the target's own default, as for any project) */
function scFont(m, lang) {
  const f = m && m.fonts && typeof m.fonts === "object" ? m.fonts[lang] : undefined;
  return typeof f === "string" && Object.prototype.hasOwnProperty.call(targetOf(lang).fonts || {}, f) ? f : "";
}
const scTitle = (s, m) => sct("view.label", { n: s.pos }) + (m && m.work ? " · " + String(m.work) : "");
/** a sample's picture (projects.js mgUrl / mgPreload): only from its own folder, the page name being ours (scJob) */
function scPicUrl(kind, p) {
  const on = SC.on;
  if (!on || !p || !/^[0-9]{3}$/.test(p.name)) return "";
  const rel = (kind === "src" ? "src/" : "out/" + on.lang + "/") + p.name + ".webp";
  return scPicBase() + on.dir + "/" + rel + scVer(SC.meta[on.dir], rel);
}
/** where the pictures come from: the second host while it answers (web/sample_boot.js wtMediaBase), else SC.base */
function scPicBase() { return window.wtMediaBase?.() || SC.base; }
/** "?v=" + the first 16 hex digits of a picture's sha256 in its folder's meta.json ("files"): a changed picture gets a new
 * address, so the site lets a browser keep each an hour (deploy/make_release.py TEMPLATE); web/sample_boot.js builds the
 * same for page 1. "" when the meta names none (tests/test_showcase.py: every picture is named) */
function scVer(m, rel) {
  const f = m && typeof m.files === "object" && m.files ? m.files : null;
  const h = f && Object.hasOwn(f, rel) ? f[rel] : null;
  return typeof h === "string" && /^[0-9a-f]{64}$/.test(h) ? "?v=" + h.slice(0, 16) : "";
}

// ---------------------------------------------------------------- the cards
function scCard(s, after) {
  const to = scLangName(s.lang);
  const b = scEl("button", "sc-card"); b.type = "button"; b.dataset.sample = s.id;
  b.setAttribute("aria-label", sct("card.open", { n: s.pos, src: scLangName(s.src), to, pages: s.pages }));
  const img = scEl("img", "sc-thumb"), th = scPicBase() + s.dir + "/thumb.webp";
  if (window.wtMediaCors?.(th)) img.crossOrigin = "anonymous";
  img.src = th; img.alt = ""; img.loading = "lazy";
  img.decoding = "async"; img.width = 120; img.height = 164;
  const txt = scEl("span", "sc-c-text");
  txt.append(scEl("span", "sc-c-name", sct("card.name", { n: s.pos })), scEl("span", "sc-c-langs", scPair(s)),
    scEl("span", "sc-c-pages", sct("card.pages", { n: s.pages })));
  b.append(img, txt);
  b.addEventListener("click", () => { after?.(); scOpen(s.id); });
  return b;
}
function scCards(after) {
  const d = scEl("div", "sc-cards");
  (SC.index || []).forEach((s) => d.append(scCard(s, after)));
  return d;
}

/* hosted */
// signed out (the hosted page): the strip in the sign-in box, in sight at once
function scStrip() {
  return;   // the sign-in box shows no samples (the landing pages and ?sample= links open them)
  const box = document.querySelector("#signin .si-box");
  if (!box || !SC.index || !SC.index.length) return;
  let st = document.getElementById("sc-strip");
  if (!st) {
    st = scEl("section", "sc-strip"); st.id = "sc-strip"; st.setAttribute("aria-labelledby", "sc-strip-h");
    const after = box.querySelector(".si-what");
    if (after) after.after(st); else box.append(st);
  }
  const h = scEl("h3", "sc-strip-h", sct("strip.h")); h.id = "sc-strip-h";
  st.replaceChildren(h, scEl("p", "sc-note", sct("strip.note")), scCards());
}
/* /hosted */
/* oss: function scStrip() {} */

// your own PC, an empty library: a shelf under the "no project yet" line (web/projects.js mgRenderJobs calls this)
function scShelf(ul) {
  /* hosted */
  // (the cloud: a visitor signed out, the left bar of the main screen behind the sign-in box (app.js appStart), or the
  // "opening soon" visitor without an account (web/cloud.js soonGuest))
  if (!ul || (typeof inCloud === "function" && inCloud() && !CLOUD.guest && !scSignedOut())) return;
  /* /hosted */
  /* oss: if (!ul || (typeof inCloud === "function" && inCloud())) return; */
  if (!SC.index) { scLoad().then(() => { if (ul.isConnected && ul.querySelector(".mg-empty") && !ul.querySelector(".sc-shelf")) scShelf(ul); }); return; }
  if (!SC.index.length) return;
  ul.querySelector(".sc-shelf")?.remove();
  const li = scEl("li", "sc-shelf");
  li.append(scEl("h3", "sc-shelf-h", sct("shelf.h")), scEl("p", "sc-note", sct("shelf.note")), scCards());
  ul.append(li);
}

/* hosted */
// signed in, no project yet: the same samples under the place for the files (index.html #nc-samples), once the list was
// read. They step aside for a chosen file and for the first project (also one that only another browser can open)
function scUnder() {
  const box = document.getElementById("nc-samples");
  if (!box) return;
  const on = typeof inCloud === "function" && inCloud() && !CLOUD.guest && !scSignedOut() && !!MG.info && !MG.jobs.length
    && !MG.files.length && !KEYS.shut.length;
  if (on && !SC.index) { scLoad().then(() => { if (SC.index) scUnder(); }); return; }
  box.hidden = !on || !SC.index.length;
  if (box.hidden) { box.replaceChildren(); return; }
  if (box.firstChild?.textContent === sct("shelf.h")) return;   // (drawn already, in the page's words)
  const h = scEl("h2", "", sct("shelf.h")); h.id = "nc-samples-h";
  box.replaceChildren(h, scEl("p", "sc-note", sct("shelf.note")), scCards());
}
window.scUnder = scUnder;
/* /hosted */

// Samples in the bottom bar (showcase.css hides it signed out, where the strip is in sight): the chooser of every sample
function scBar() {
  const top = document.querySelector("#legal-foot .ab-top");
  if (!top || !SC.index || !SC.index.length) return;
  let b = document.getElementById("sc-bar");
  if (!b) {
    b = scEl("button"); b.type = "button"; b.id = "sc-bar"; b.setAttribute("aria-haspopup", "dialog"); b.setAttribute("aria-controls", "sc-choose");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
    for (const d of ["M4 5.5h6a2 2 0 0 1 2 2V19a1.6 1.6 0 0 0-1.6-1.6H4z", "M20 5.5h-6a2 2 0 0 0-2 2V19a1.6 1.6 0 0 1 1.6-1.6H20z"]) {
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); svg.append(p);
    }
    b.append(svg, scEl("span", "sc-bar-word"));
    b.addEventListener("click", () => scChoose());
    const tools = document.getElementById("ab-tools");
    if (tools) tools.after(b); else top.append(b);
  }
  b.querySelector(".sc-bar-word").textContent = sct("bar.samples");
  b.title = sct("bar.samplesTitle");
}

// ---------------------------------------------------------------- the boxes of the sample (the app's OV stack, app.js)
// The chooser (Samples, Other samples) and Sources and licence are app boxes: ovOpen puts them on the same stack as ⚙ and
// 💳, so the page's key handlers (which wait while OV.open) and any app box that opens later treat them as theirs.
function scBox(id, labelKey) {
  let ov = document.getElementById(id);
  if (ov) return ov;
  ov = scEl("div", "overlay sc-ov"); ov.id = id; ov.hidden = true;
  const box = scEl("div", "overlay-box sc-dlg"); box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", id + "-h");
  const head = scEl("div", "overlay-head");
  const h = scEl("h2", "sc-dlg-h"); h.id = id + "-h"; h.dataset.k = labelKey;
  const close = scEl("button", "ghost sm sc-dlg-close"); close.type = "button";
  close.addEventListener("click", () => ovClose(id));
  head.append(h, close);
  const body = scEl("div", "sc-dlg-body");
  box.append(head, body); ov.append(box);
  ov.addEventListener("click", (e) => { if (e.target === ov) ovClose(id); });
  document.body.append(ov);
  return ov;
}
function scBoxWords(ov) {
  ov.querySelector(".sc-dlg-h").textContent = sct(ov.querySelector(".sc-dlg-h").dataset.k);
  ov.querySelector(".sc-dlg-close").textContent = sct("view.close");
}
/** every sample to choose from (one sample: it opens at once) */
async function scChoose() {
  await scLoad();
  if (!SC.index.length) return;
  if (SC.index.length === 1 && !SC.on) { scOpen(SC.index[0].id); return; }
  const ov = scBox("sc-choose", "choose.h");
  scBoxWords(ov);
  const body = ov.querySelector(".sc-dlg-body");
  body.replaceChildren(scEl("p", "sc-note", sct("choose.note")), scCards(() => ovClose("sc-choose", false)));
  if (SC.on) body.querySelectorAll(".sc-card").forEach((c) => { if (c.dataset.sample === SC.on.id) c.setAttribute("aria-current", "true"); });
  ovOpen("sc-choose", !!OV.open);
}
/** ⓘ Sources and licence, from meta.json (text only; links only when https): its sentences in the page's language (scSay) */
function scInfo() {
  const on = SC.on, m = on && SC.meta[on.dir];
  if (!m) return;
  const ov = scBox("sc-info", "info.h");
  scBoxWords(ov);
  const dl = scEl("dl", "sc-dl");
  const row = (key, ...nodes) => { if (!nodes.length) return; const dd = scEl("dd"); dd.append(...nodes); dl.append(scEl("dt", "", sct(key)), dd); };
  const link = (text, url) => { if (!scHttps(url)) return document.createTextNode(text); const a = scEl("a", "", text); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
  if (m.work) row("info.work", document.createTextNode(String(m.work)));
  if (Array.isArray(m.authors) && m.authors.length) {
    row("info.by", document.createTextNode(m.authors.map((a) => [a.name, a.life ? "(" + a.life + ")" : "", a.role ? "· " + scSay(a.role) : ""].filter(Boolean).join(" ")).join("; ")));
  }
  if (m.published) row("info.published", document.createTextNode(scSay(m.published)));
  const L = m.licence || {};
  const kind = { pd: "info.pd", "cc-by-4.0": "info.cc", permission: "info.permission", own: "info.own" }[L.kind];
  if (kind) row("info.licence", link(sct(kind), L.url));
  if (L.holder) row("info.holder", document.createTextNode(String(L.holder)));
  if (L.scope) row("info.scope", document.createTextNode(scSay(L.scope)));
  if (Array.isArray(L.basis) && L.basis.length) { const ul = scEl("ul"); L.basis.forEach((b) => ul.append(scEl("li", "", scSay(b)))); row("info.basis", ul); }
  if (m.source) {
    const n = [link(String(m.source.name || m.source.url || ""), m.source.url)];
    if (m.source.doi) n.push(document.createTextNode(" · DOI " + m.source.doi));
    row("info.source", ...n);
  }
  if (m.attribution && m.attribution.changes) row("info.changes", document.createTextNode(scSay(m.attribution.changes)));
  const made = m.made || {};
  if (!made.placeholder && (made.how || made.date || made.fixes)) {
    // our own work was not made in the app: its "how" says how it was made, no count of the editor's fixes
    const f = made.fixes && typeof made.fixes === "object" && L.kind !== "own" ? made.fixes[on.lang] : undefined;
    const parts = [scSay(made.how), made.date, Number.isInteger(f) ? (f ? sct("info.fixes", { n: f }) : sct("info.noFixes")) : ""].filter(Boolean);
    row("info.made", document.createTextNode(parts.join(" · ")));
  }
  const ol = scEl("ol");
  m.pages.forEach((p) => { const li = scEl("li"); li.append(link(scSay(p.label || p.p), p.url)); ol.append(li); });
  row("info.pages", ol);
  ov.querySelector(".sc-dlg-body").replaceChildren(dl);
  ovOpen("sc-info", !!OV.open);
}

// ---------------------------------------------------------------- the sample bar (over the project screen)
function scSbar() {
  const v = document.getElementById("mg-viewer"), on = SC.on;
  if (!v || !on) return;
  const s = scEntry(on.id), m = SC.meta[on.dir];
  let bar = document.getElementById("sc-sbar");
  if (!bar) { bar = scEl("section", "sc-sbar"); bar.id = "sc-sbar"; v.prepend(bar); }
  bar.setAttribute("aria-label", sct("view.label", { n: s.pos }));
  // the sample's head: its number and its one pair ("English → Korean"; no switch: the target is the sample's own)
  const tag = scEl("p", "sc-sb-tag");
  tag.append(scEl("b", "", sct("view.label", { n: s.pos })), document.createTextNode(" · "), scEl("span", "sc-sb-pair", scPair(s)),
    document.createTextNode(" · " + sct("view.readonly")));
  const btn = (id, cls, key, fn) => { const b = scEl("button", cls, sct(key)); b.type = "button"; b.id = id; b.addEventListener("click", fn); return b; };
  const acts = scEl("div", "sc-sb-acts");
  const other = btn("sc-sb-other", "ghost sm", "view.other", () => scChoose());
  other.setAttribute("aria-haspopup", "dialog"); other.hidden = (SC.index || []).length < 2;
  const info = btn("sc-sb-info", "ghost sm", "view.info", () => scInfo()); info.setAttribute("aria-haspopup", "dialog"); info.hidden = !m;
  acts.append(other, info, btn("sc-sb-own", "primary sm", "pop.own", () => scOwn()), btn("sc-sb-close", "ghost sm", "view.closeSample", () => scLeave()));
  const attr = scEl("p", "sc-sb-attr", m && m.attribution ? scSay(m.attribution.short) : "");
  const ph = scEl("p", "sc-sb-ph", sct("view.placeholder")); ph.hidden = !(m && m.made && m.made.placeholder);
  bar.replaceChildren(tag, acts, attr, ph);
}

// ---------------------------------------------------------------- open / leave
// the page is ready for a sample once GET /api/info is in (the languages, the fonts) and, signed in, the account's page
// has loaded (app.js appStart / appRest call scReady): opening earlier would leave the account's list half loaded
SC.boot = new Promise((res) => { SC.bootRes = res; });
function scReady() {
  if (SC.booted) return;
  SC.booted = true; SC.bootRes();
}
async function scOpen(id) {
  const ticket = ++SC.opening;
  await scLoad();
  const s = scEntry(id);
  if (!s) return false;
  // its files come in while the page gets ready (GET /api/info): only the opening waits for it
  const meta = scMeta(s);
  const file = (s.dir + "/" + s.lang) in SC.lines ? null : scLinesFile(s);
  file?.catch(() => {});   // (read below, or not at all when the meta is refused)
  await SC.boot;
  const m = await meta;
  if (ticket !== SC.opening) return false;   // a newer open (or a leave) since
  if (!m) { if (typeof toast === "function") toast(tLater(sct, "view.error"), true); return false; }
  const L = await scLines(s, m, file);
  if (ticket !== SC.opening) return false;
  if (!SC.on) {
    // the person's own project: its unsaved lines are asked about, its place kept for the way back
    if (typeof MG !== "undefined" && MG.job && kpAll()) { await window.kcSave?.(); if (ticket !== SC.opening) return false; }
    if (typeof MG !== "undefined" && MG.job && kpLost() && !confirm(kpLeaveWords())) return false;
    SC.back = { id: typeof MG !== "undefined" && MG.job && !MG.job.sample ? MG.job.id : null, page: MG.page, view: MG.view, how: MG.viewHow, boxes: !!MG.boxes,
      nc: !!document.querySelector(".mg-wrap.nc-on") };
  }
  scPopClose(false);
  for (const box of ["sc-choose", "sc-info"]) if (OV.open === box) ovClose(box, false);
  // the finder of the person's own project closes (web/find.js: on a sample it would find words, but change nothing)
  if (typeof FD !== "undefined" && FD.open && typeof fdClose === "function") fdClose(false);
  SC.on = { id: s.id, dir: s.dir, lang: s.lang };
  document.body.classList.add("sc-mode");
  window.mgSampleShow(scJob(s, m, L));
  if (document.querySelector(".mg-wrap.nc-on")) window.ncShow?.(false);   // ("Add a project" over the screen: the sample in sight; back after)
  scSbar();
  const v = document.getElementById("mg-viewer");
  if (v) v.scrollIntoView({ block: "start" });
  const h = document.getElementById("mg-title-view"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  return true;
}
/** back to the person's own page: their project as it was (signed in, your own PC), or the sign-in box (signed out) */
function scLeave(restore = true) {
  SC.opening++;
  if (!SC.on) return;
  scPopClose(false);
  for (const box of ["sc-choose", "sc-info"]) if (OV.open === box) ovClose(box, false);
  SC.on = null;
  const back = SC.back; SC.back = null;
  document.body.classList.remove("sc-mode");
  document.getElementById("sc-sbar")?.remove();
  window.mgSampleEnd?.(restore ? back : null);
  if (scSignedOut()) setTimeout(() => document.getElementById("si-email")?.focus(), 0);
}
/** "Translate your own pages →": signed out, the sign-in box; signed in or on your own PC, a new project */
function scOwn() {
  const out = scSignedOut();
  scLeave(!out);
  if (out) { window.siShow?.(); return; }
  if (typeof window.ncShow === "function") window.ncShow(true);
  else { const dz = document.getElementById("mg-drop"); if (dz) { dz.scrollIntoView({ block: "center" }); dz.focus({ preventScroll: true }); } }
}
/** app.js api() / apiUpload(): a request naming a sample, refused before it left (counted for the test) */
const scRefusedSeen = () => { SC.refused++; };   // (SC.refused: a guarded click never gets this far; tests/ui_showcase.js)

// ---------------------------------------------------------------- the guard
// Where it acts: the project screen a sample is shown in, and the agent's button (the agent edits the open project).
const SC_SCOPE = "#mg-viewer, #mg-reader, #agent-btn";
// The sample's own parts, never stopped: its bar and its pop-up
const SC_OWN = "#sc-sbar, #sc-pop";
// The controls that only look (turn pages, change the view or the page size, open the reader, read the source, show the
// lines elsewhere): matched on the control itself. Everything else that can be clicked, typed or pressed is stopped.
const SC_LOOK = ["#mg-prev", "#mg-next", "#mg-pageno", "#ed-jump", "#mg-view > button", "#mg-fit > button", "#mg-read", "#mg-source-toggle", "#mg-source a[href]",
  "#mg-source [data-copy-link]", "#rd-more", "#rd-m-source", "#mg-looks-left [data-left]",
  "#ln-next", "#mg-units .mg-unit", "#mg-units [data-back]", "#rd-edit", "#ed-close", "#ed-lines-btn", "#ed-lfold",
  "#mgr-close", "#mgr-prev", "#mgr-next", "#mgr-view > button", "#mgr-fit", "#mgr-full", "#mgr-keys-btn", "#mgr-keys", "#mgr-slider"];
// what counts as a control (the nearest one around the target)
const SC_ACT = "button, a[href], input, select, textarea, label, summary, [contenteditable], [draggable=\"true\"], .mg-box, "
  + "[role=button], [role=switch], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=option], [role=slider], [role=textbox], "
  + "[tabindex]:not([tabindex=\"-1\"])";
// The rest of the page while a sample is open (the library, the header, the bottom bar, a file dropped): using it closes
// the sample first, then the action runs as usual (it is the person's own: nothing of it is refused). These only look
// or open a menu, and keep the sample:
const SC_OUT_LOOK = "#ui-lang, #theme-btn, #theme-item, #top-more, #top-menu, #sc-bar, #sc-strip, "
  + "#legal-foot a[href], #ab-why, #ab-tools, #sc-choose, #sc-info";
// the app boxes that keep the sample open (app.js ovOpen): its own and the page's About
const SC_BOXES = ["sc-choose", "sc-info", "about", "ab-box", "why-box"];
function scOutside(t) {
  if (!SC.on || (typeof OV !== "undefined" && OV.open) || !t || !t.closest) return false;
  if (t.closest(SC_SCOPE) || t.closest(SC_OWN)) return false;
  const el = t.closest(SC_ACT);
  return !!el && !el.closest(SC_OUT_LOOK);
}
/** app.js ovOpen: an app box opens; the pop-up goes; a box of the person's own closes the sample first */
function scOvOpen(id) {
  scPopClose(false);
  if (SC.on && !SC_BOXES.includes(id)) scLeave(true);
}
// a field a line's words are in: read and selected, never typed in (a number field, a line's letter size, is a control:
// choosing it already says why, as a menu does)
const scField = (el) => !!el && (el.tagName === "TEXTAREA" || el.isContentEditable
  || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|range|color|file|image|number)$/i.test(el.type || "")));
const scNum = (el) => !!el && el.tagName === "INPUT" && /^number$/i.test(el.type || "");
const scPicker = (el) => !!el && (el.tagName === "SELECT" || scNum(el));
const scLook = (el) => !!el && SC_LOOK.some((sel) => el.matches(sel));
const scNative = (el) => /^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY|LABEL)$/.test(el.tagName);
/** the screen part and the control a target is in, or null outside the guard's reach */
function scHit(t) {
  if (!t || !t.closest || t.closest(SC_OWN)) return null;
  const root = t.closest(SC_SCOPE);
  if (!root) return null;
  const el = t.closest(SC_ACT);
  return { root, el: el && root.contains(el) ? el : null };
}
const scActive = () => !!SC.on && !(typeof OV !== "undefined" && OV.open);
function scStop(e) { e.preventDefault(); e.stopImmediatePropagation(); }
/** a box of the page chosen as the editor chooses it (its outline, its row in the lines), without the editor's card */
function scSelect(id) {
  const key = String(id);
  document.querySelectorAll("#mg-stage .mg-box").forEach((b) => {
    const on = b.dataset.u === key;
    b.classList.toggle("rd-sel", on);
    if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  });
  const rows = [...document.querySelectorAll("#mg-units .mg-unit")], row = rows.find((r) => r.dataset.u === key);
  rows.forEach((r) => r.classList.toggle("sel", r === row));
  // its row in sight inside the lines list only (the page itself stays where the person clicked)
  let box = row?.parentElement;
  while (box && box !== document.body && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (row && box && box !== document.body) {
    const r = row.getBoundingClientRect(), c = box.getBoundingClientRect();
    if (r.top < c.top) box.scrollTop -= c.top - r.top;
    else if (r.bottom > c.bottom) box.scrollTop += r.bottom - c.bottom;
  }
}
function scDeny(e, anchor) {
  scStop(e);
  const box = anchor?.closest?.(".mg-box");
  if (box) scSelect(Number(box.dataset.u));
  scPopShow(anchor && anchor.getClientRects().length ? anchor : document.getElementById("mg-stage") || document.body);
}
function scGuardPointer(e) {
  if (!scActive()) return;
  const h = scHit(e.target);
  if (!h) return;
  if (h.el && (scLook(h.el) || scField(h.el))) return;
  if (!h.el && e.target.closest("#mgr-stage")) return;   // the reader's page: its bars and swipes
  if (!h.el && !e.target.closest("#mg-stage")) return;   // a plain part of the screen
  scStop(e);   // no drag starts (a box, a frame, a drawing); the click that follows says why
}
function scGuardClick(e) {
  if (!SC.on) return;
  if (SC.pop && !e.target.closest?.("#sc-pop")) scPopClose(false);
  if (scOutside(e.target)) { scLeave(true); return; }   // (the click goes on to its own handler)
  if (!scActive()) return;
  const h = scHit(e.target);
  if (!h) return;
  if (h.el && (scLook(h.el) || scField(h.el))) return;
  if (scBoxOf(e.target)) return;   // a box in ✎ Edit mode: its line chosen (web/reader.js edPick), a look
  if (!h.el) return;
  scDeny(e, h.el);
}
// a box on the page itself (not a button inside one): choosing it only looks
const scBoxOf = (t) => { const b = t?.closest?.("#mg-stage .mg-box"); return b && !t.closest("button") ? b : null; };
function scGuardDbl(e) {
  if (!scActive()) return;
  const h = scHit(e.target);
  if (!h || (h.el && (scLook(h.el) || scField(h.el)))) return;
  if (scBoxOf(e.target)) { scStop(e); return; }   // (its two clicks chose it twice: nothing to refuse)
  if (h.el || e.target.closest("#mg-title-view, #mg-stage")) scDeny(e, h.el || e.target);
  else scStop(e);
}
// keys that only look or belong to the browser (with Ctrl / ⌘): copy, select all, reload, print, zoom, tabs
const SC_MOD_OK = new Set(["c", "a", "r", "p", "l", "t", "w", "n", "0", "+", "-", "=", "_", "tab", "pageup", "pagedown", "home", "end",
  "arrowleft", "arrowright", "arrowup", "arrowdown", "shift", "control", "meta", "alt"]);
const SC_NAV = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);
function scGuardKey(e) {
  if (!SC.on) return;
  if (SC.pop) { scPopKey(e); return; }
  if (!scActive()) return;
  const t = e.target, k = e.key || "", low = k.toLowerCase();
  if (t.closest?.("#sc-sbar") && scOwnKey(e)) return;   // its own buttons: Tab, Enter, Space, Esc, arrows; app keys as anywhere
  if (["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Tab", "Escape", "Dead", "Unidentified", "Process"].includes(k)) return;
  if (/^F[0-9]{1,2}$/.test(k)) return;
  const inScope = !!t.closest?.(SC_SCOPE);
  // Alt + arrows on a cover of the person's own list moves it (app.js ordStep): theirs, so the sample is closed first
  if (!inScope && e.altKey && k.startsWith("Arrow") && t.closest?.("#mg-jobs") && scOutside(t)) { scLeave(true); return; }
  if ((scField(t) || scNum(t)) && !inScope) return;   // the person's own fields (the library, a new project's name)
  const deny = () => scDeny(e, inScope ? t : document.getElementById("mg-stage"));
  if (e.ctrlKey || e.metaKey) {
    if (e.altKey) return deny();
    if (low === "f") { e.stopImmediatePropagation(); return; }   // the browser's own find (not the project's find and replace)
    if (SC_MOD_OK.has(low)) return;
    return deny();   // undo, redo, save, paste, cut …
  }
  if (e.altKey) {
    if (e.code === "KeyR" || low === "r" || e.code === "KeyE" || low === "e" || k.startsWith("Arrow")) return;   // the reader, ✎ Edit mode (a look); the browser's back and forward
    return deny();   // every other Alt shortcut
  }
  if (scField(t) && scLook(t)) return;   // (the page number's field: a page turn)
  if (scField(t)) {   // a line's words: read, never typed
    if (k.length === 1 || k === "Backspace" || k === "Delete" || k === "Enter") return deny();
    return;
  }
  if (inScope && scPicker(t)) return deny();
  // Enter or Space on a box: its line chosen (a look); its other keys (the arrows move a text) stay refused
  if (inScope && (k === "Enter" || k === " ") && !e.ctrlKey && !e.metaKey && !e.altKey && scBoxOf(t) === t) return;
  const h = inScope ? scHit(t) : null;
  if (h?.el && !scLook(h.el) && !scNative(h.el) && (k === "Enter" || k === " " || SC_NAV.has(k) || k === "Delete" || k === "Backspace")) return deny();
  if (k === "Delete" || k === "Backspace") return deny();
  // the reader's one-key settings that are saved with the project: the page turning (D) and the strip (S)
  if (typeof MGR !== "undefined" && MGR.open && (low === "d" || low === "s") && !(typeof mgrSingleKeys === "function" && !mgrSingleKeys())) return deny();
}
function scGuardEdit(e) {   // typing (any kind: a key, an input method, the clipboard, a drop) in the screen's fields
  if (!scActive()) return;
  const h = scHit(e.target);
  if (!h || (h.el && scLook(h.el))) return;
  if (e.type === "input" || e.type === "change") { e.stopImmediatePropagation(); return; }   // no handler sees a change
  if (e.type === "compositionstart") { e.target.blur?.(); scPopShow(e.target); return; }
  scDeny(e, h.el || e.target);
}
function scGuardDrag(e) {
  if (e.type === "drop" && SC.on && !(typeof OV !== "undefined" && OV.open) && !scHit(e.target)) { scLeave(true); return; }   // pages dropped on the library: theirs
  if (!scActive()) return;
  if (scHit(e.target)) scStop(e);
}
function scGuardSubmit(e) { if (scActive() && scHit(e.target)) scStop(e); }
(function scGuardStart() {
  const w = window, cap = { capture: true };
  w.addEventListener("pointerdown", scGuardPointer, cap);
  w.addEventListener("mousedown", scGuardPointer, cap);
  w.addEventListener("click", scGuardClick, cap);
  w.addEventListener("auxclick", scGuardClick, cap);
  w.addEventListener("dblclick", scGuardDbl, cap);
  w.addEventListener("keydown", scGuardKey, cap);
  for (const k of ["beforeinput", "paste", "cut", "input", "change", "compositionstart"]) w.addEventListener(k, scGuardEdit, cap);
  for (const k of ["dragstart", "drop"]) w.addEventListener(k, scGuardDrag, cap);
  w.addEventListener("submit", scGuardSubmit, cap);
})();

// ---------------------------------------------------------------- the pop-up
function scPopBuild() {
  let p = document.getElementById("sc-pop");
  if (p) return p;
  p = scEl("div", "sc-pop"); p.id = "sc-pop"; p.hidden = true;
  p.setAttribute("role", "dialog"); p.setAttribute("aria-labelledby", "sc-pop-h"); p.setAttribute("aria-describedby", "sc-pop-t");
  const h = scEl("h3", "sc-pop-h"); h.id = "sc-pop-h";
  const tx = scEl("p", "sc-pop-t"); tx.id = "sc-pop-t";
  const own = scEl("button", "primary sm sc-pop-own"); own.type = "button"; own.id = "sc-pop-own";
  own.addEventListener("click", () => { scPopClose(false); scOwn(); });
  const ok = scEl("button", "ghost sm sc-pop-ok"); ok.type = "button"; ok.id = "sc-pop-ok";
  ok.addEventListener("click", () => scPopClose(true));
  const row = scEl("div", "sc-pop-row"); row.append(own, ok);
  p.append(h, tx, row);
  document.body.append(p);
  return p;
}
function scPopShow(anchor) {
  const p = scPopBuild();
  p.querySelector("#sc-pop-h").textContent = sct("pop.title");
  p.querySelector("#sc-pop-t").textContent = sct("pop.text");
  p.querySelector("#sc-pop-own").textContent = sct("pop.own");
  p.querySelector("#sc-pop-ok").textContent = sct("pop.ok");
  p.hidden = false;
  SC.pop = { anchor };
  scPopPlace();
  p.querySelector("#sc-pop-ok").focus({ preventScroll: true });
}
/** next to what was clicked: under it, else over it, inside the window */
function scPopPlace() {
  const p = document.getElementById("sc-pop"), a = SC.pop?.anchor;
  if (!p || p.hidden) return;
  const r = a && a.getClientRects().length ? a.getBoundingClientRect() : { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3, width: 0 };
  const pw = p.offsetWidth, ph = p.offsetHeight, m = 8;
  let x = r.left + r.width / 2 - pw / 2, y = r.bottom + m;
  if (y + ph > innerHeight - m) y = r.top - ph - m;
  if (y < m) y = Math.max(m, Math.min(innerHeight - ph - m, r.top + m));
  x = Math.max(m, Math.min(innerWidth - pw - m, x));
  p.style.setProperty("left", Math.round(x) + "px");
  p.style.setProperty("top", Math.round(y) + "px");
}
function scPopClose(focusBack) {
  const p = document.getElementById("sc-pop");
  const a = SC.pop?.anchor; SC.pop = null;
  if (!p || p.hidden) return;
  const had = p.contains(document.activeElement);
  p.hidden = true;
  if (had) document.activeElement.blur();   // (no key goes to a hidden pop-up)
  if (!focusBack || !a || !document.contains(a) || !a.getClientRects().length) return;
  // a page box is hidden from screen readers (aria-hidden): its line's row takes the focus, else (no row, or the rows
  // folded away: ✎ Edit mode's lines column in Side by side) the page
  let to = a;
  if (a.closest('[aria-hidden="true"]') || a.matches(".mg-box")) {
    const row = document.querySelector(`#mg-units .mg-unit[data-u="${a.closest(".mg-box")?.dataset.u}"]`);
    to = row?.getClientRects().length ? row : document.getElementById("mg-stage");
    if (to && !to.hasAttribute("tabindex")) to.tabIndex = -1;
  }
  to?.focus?.({ preventScroll: true });
}
/** the keys a sample's own buttons (its bar, the pop-up) take: Tab, Enter, Space, Esc, the arrows, without Ctrl / Alt / ⌘ */
const scOwnKey = (e) => !e.ctrlKey && !e.metaKey && !e.altKey
  && ["Tab", "Enter", " ", "Escape", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key);
function scPopKey(e) {
  const p = document.getElementById("sc-pop");
  if (!p || p.hidden) { SC.pop = null; return; }
  if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); scPopClose(true); return; }
  if (e.key === "Tab") {
    const f = [...p.querySelectorAll("button")], i = f.indexOf(document.activeElement);
    e.preventDefault(); e.stopImmediatePropagation();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    return;
  }
  if (!p.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); p.querySelector("#sc-pop-ok").focus(); return; }
  if (scOwnKey(e)) return;   // its two buttons
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key || "").toLowerCase() === "f") { e.stopImmediatePropagation(); return; }   // the browser's find
  e.preventDefault(); e.stopImmediatePropagation();   // every app key (undo, Alt + E, …): nothing runs from here
}
window.addEventListener("resize", () => scPopPlace());
window.addEventListener("scroll", () => scPopPlace(), { passive: true, capture: true });

// 🌐 a new page language (app.js uiRelang)
function scRelang() {
  scBar(); scStrip();
  document.querySelectorAll("#mg-jobs .sc-shelf").forEach((li) => scShelf(li.parentElement));
  if (SC.on) {
    const s = scEntry(SC.on.id), m = SC.meta[SC.on.dir];   // (the sample and its target stay as they are: only the words change)
    if (s && typeof MG !== "undefined" && MG.job?.sample) { MG.job.title = scTitle(s, m); window.mgRelang?.(); }
    scSbar();
  }
  if (SC.pop) scPopShow(SC.pop.anchor);
  for (const id of ["sc-choose", "sc-info"]) if (OV.open === id) { if (id === "sc-info") { ovClose(id, false); scInfo(); } else { ovClose(id, false); scChoose(); } }
}

// ?sample=<id> (the landing pages' cards, "s3-ko"): an id of index.json opens that sample once the page is ready; an
// older link to a folder (?sample=3 or s3) opens that folder's first sample; anything else nothing
(function scStart() {
  let q = "";
  try {
    const u = new URL(location.href);
    q = u.searchParams.get("sample") || "";
    if (u.searchParams.has("sample")) { u.searchParams.delete("sample"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); }
  } catch (e) { /* no address to read */ }
  const dir = /^[1-9][0-9]{0,2}$/.test(q) ? "s" + q : SC_DIR.test(q) ? q : "";
  scLoad().then(() => {
    const s = SC_ID.test(q) ? scEntry(q) : dir ? (SC.index || []).find((x) => x.dir === dir) : null;
    if (s) scOpen(s.id);
  });
})();
window.scShelf = scShelf;
window.scRelang = scRelang;
window.scOpen = scOpen;
window.scLeave = scLeave;
window.scReady = scReady;
window.scRefusedSeen = scRefusedSeen;
window.scWord = sct;
window.scPicUrl = scPicUrl;
window.scPopClose = scPopClose;
window.scOvOpen = scOvOpen;
