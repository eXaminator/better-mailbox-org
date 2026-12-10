/*
 * Einstellungen: Standardwerte, Katalog der Hover-Buttons und Laden aus chrome.storage.sync.
 * Wird von den Content-Scripts und der Einstellungsseite geladen.
 */

// Alle Buttons, die in der Hover-Leiste verfügbar sind (Reihenfolge = Vorschlag in den Einstellungen)
globalThis.BMO_HOVER_BUTTONS = Object.freeze([
    { id: 'archive',  label: 'Archivieren',          icon: 'archive' },
    { id: 'delete',   label: 'Löschen',              icon: 'trash' },
    { id: 'seen',     label: 'Gelesen / Ungelesen',  icon: 'envelope' },
    { id: 'favorite', label: 'Stern (Favorit)',      icon: 'star' },
    { id: 'spam',     label: 'Spam / Kein Spam',     icon: 'spam' },
    { id: 'move',     label: 'Verschieben …',        icon: 'move' },
    { id: 'reply',    label: 'Antworten',            icon: 'reply' },
    { id: 'replyAll', label: 'Allen antworten',      icon: 'replyAll' },
    { id: 'forward',  label: 'Weiterleiten',         icon: 'forward' }
]);

globalThis.BMO_DEFAULTS = Object.freeze({
    // Mail-Liste: Klick auf den Avatar wählt die Mail aus (Häkchen statt Bild)
    avatarSelect: true,

    // Mail-Liste: Klick öffnet eine Mail nur (ohne sie auszuwählen). Auswahl per Strg/Cmd/Shift oder Avatar,
    // immer mit Häkchen; links in der Listen-Toolbar ein Button „Auswahl aufheben“
    openWithoutSelect: true,

    // Mail-Liste: Hover-Leiste; hoverButtons = sichtbare Buttons in dieser Reihenfolge
    hoverActions: true,
    hoverButtons: ['archive', 'delete', 'seen', 'favorite'],

    // Stern-Button: 'category' = Kategorie umschalten, 'color' = Farbmarkierung umschalten
    favoriteMode: 'category',
    favoriteCategoryName: 'Favoriten',
    favoriteCategoryId: '',      // optional, falls die Kategorie nicht über den Namen gefunden wird
    favoriteColor: '10',         // nur bei 'color': 1=Rot, 7=Orange, 10=Gelb …

    // Favicon: Zahl ungelesener Mails im Posteingang als Badge
    faviconBadge: true,
    faviconShowZero: true,
    faviconColor: '#d93025',
    faviconZeroColor: '#6b7280',

    // Tab-Titel: Zahl ungelesener Mails in Klammern voranstellen, z. B. „(3) Posteingang“
    titleCount: false
});

// Einstellungen laden, mit Standardwerten auffüllen und alte Formate übernehmen
globalThis.BMO_loadSettings = async function () {
    const stored = await chrome.storage.sync.get(null);
    const cfg = { ...BMO_DEFAULTS, ...stored };

    // 1.0.0 hatte einzelne Schalter (hoverArchive, hoverDelete, …) statt der Liste
    if (!Array.isArray(stored.hoverButtons) && ['hoverArchive', 'hoverDelete', 'hoverSeen', 'hoverFavorite'].some((k) => k in stored)) {
        cfg.hoverButtons = ['archive', 'delete', 'seen', 'favorite']
            .filter((id) => stored['hover' + id[0].toUpperCase() + id.slice(1)] !== false);
    }
    const known = new Set(BMO_HOVER_BUTTONS.map((b) => b.id));
    cfg.hoverButtons = [...new Set(cfg.hoverButtons)].filter((id) => known.has(id));
    return cfg;
};
