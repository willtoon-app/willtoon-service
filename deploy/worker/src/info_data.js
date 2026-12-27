// Written by deploy/worker/build_info.py (do not edit by hand): what GET /api/info answers.
export default {
 "version": "0.1.0",
 "installed": {
  "layout": true,
  "lama": true,
  "ocr": {
   "manga-ocr": true,
   "vlm": true,
   "paddle-ko": true,
   "paddle-en": true,
   "paddle-ru": true,
   "paddle-latin": true,
   "paddle-cyr": true
  },
  "llm": true
 },
 "langs": {
  "en": {
   "name": "English",
   "native": "English",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": true
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "en_comic": "Comic Neue Bold (comic hand)",
     "en_comic_italic": "Comic Neue Bold Italic (thoughts, emphasis)",
     "en_comic_light": "Comic Neue Regular (thin: whispers)",
     "en_comic_light_italic": "Comic Neue Italic (thin: whispered thoughts)",
     "en_shout": "Bangers (loud: shouts, sound effects)"
    },
    "default_font": "en_comic",
    "css": {
     "en_comic": [
      "Comic Neue",
      700,
      "normal"
     ],
     "en_comic_italic": [
      "Comic Neue",
      700,
      "italic"
     ],
     "en_comic_light": [
      "Comic Neue",
      400,
      "normal"
     ],
     "en_comic_light_italic": [
      "Comic Neue",
      400,
      "italic"
     ],
     "en_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.9,
    "caps": true,
    "honorifics": true
   }
  },
  "de": {
   "name": "German",
   "native": "Deutsch",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "en_comic": "Comic Neue Bold (comic hand)",
     "en_comic_italic": "Comic Neue Bold Italic (thoughts, emphasis)",
     "en_comic_light": "Comic Neue Regular (thin: whispers)",
     "en_comic_light_italic": "Comic Neue Italic (thin: whispered thoughts)",
     "en_shout": "Bangers (loud: shouts, sound effects)"
    },
    "default_font": "en_comic",
    "css": {
     "en_comic": [
      "Comic Neue",
      700,
      "normal"
     ],
     "en_comic_italic": [
      "Comic Neue",
      700,
      "italic"
     ],
     "en_comic_light": [
      "Comic Neue",
      400,
      "normal"
     ],
     "en_comic_light_italic": [
      "Comic Neue",
      400,
      "italic"
     ],
     "en_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.85,
    "caps": true,
    "honorifics": true
   }
  },
  "es": {
   "name": "Spanish",
   "native": "Español",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "en_comic": "Comic Neue Bold (comic hand)",
     "en_comic_italic": "Comic Neue Bold Italic (thoughts, emphasis)",
     "en_comic_light": "Comic Neue Regular (thin: whispers)",
     "en_comic_light_italic": "Comic Neue Italic (thin: whispered thoughts)",
     "en_shout": "Bangers (loud: shouts, sound effects)"
    },
    "default_font": "en_comic",
    "css": {
     "en_comic": [
      "Comic Neue",
      700,
      "normal"
     ],
     "en_comic_italic": [
      "Comic Neue",
      700,
      "italic"
     ],
     "en_comic_light": [
      "Comic Neue",
      400,
      "normal"
     ],
     "en_comic_light_italic": [
      "Comic Neue",
      400,
      "italic"
     ],
     "en_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.9,
    "caps": true,
    "honorifics": true
   }
  },
  "fr": {
   "name": "French",
   "native": "Français",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "en_comic": "Comic Neue Bold (comic hand)",
     "en_comic_italic": "Comic Neue Bold Italic (thoughts, emphasis)",
     "en_comic_light": "Comic Neue Regular (thin: whispers)",
     "en_comic_light_italic": "Comic Neue Italic (thin: whispered thoughts)",
     "en_shout": "Bangers (loud: shouts, sound effects)"
    },
    "default_font": "en_comic",
    "css": {
     "en_comic": [
      "Comic Neue",
      700,
      "normal"
     ],
     "en_comic_italic": [
      "Comic Neue",
      700,
      "italic"
     ],
     "en_comic_light": [
      "Comic Neue",
      400,
      "normal"
     ],
     "en_comic_light_italic": [
      "Comic Neue",
      400,
      "italic"
     ],
     "en_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.88,
    "caps": true,
    "honorifics": true
   }
  },
  "id": {
   "name": "Indonesian",
   "native": "Bahasa Indonesia",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "en_comic": "Comic Neue Bold (comic hand)",
     "en_comic_italic": "Comic Neue Bold Italic (thoughts, emphasis)",
     "en_comic_light": "Comic Neue Regular (thin: whispers)",
     "en_comic_light_italic": "Comic Neue Italic (thin: whispered thoughts)",
     "en_shout": "Bangers (loud: shouts, sound effects)"
    },
    "default_font": "en_comic",
    "css": {
     "en_comic": [
      "Comic Neue",
      700,
      "normal"
     ],
     "en_comic_italic": [
      "Comic Neue",
      700,
      "italic"
     ],
     "en_comic_light": [
      "Comic Neue",
      400,
      "normal"
     ],
     "en_comic_light_italic": [
      "Comic Neue",
      400,
      "italic"
     ],
     "en_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.92,
    "caps": true,
    "honorifics": true
   }
  },
  "it": {
   "name": "Italian",
   "native": "Italiano",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "en_comic": "Comic Neue Bold (comic hand)",
     "en_comic_italic": "Comic Neue Bold Italic (thoughts, emphasis)",
     "en_comic_light": "Comic Neue Regular (thin: whispers)",
     "en_comic_light_italic": "Comic Neue Italic (thin: whispered thoughts)",
     "en_shout": "Bangers (loud: shouts, sound effects)"
    },
    "default_font": "en_comic",
    "css": {
     "en_comic": [
      "Comic Neue",
      700,
      "normal"
     ],
     "en_comic_italic": [
      "Comic Neue",
      700,
      "italic"
     ],
     "en_comic_light": [
      "Comic Neue",
      400,
      "normal"
     ],
     "en_comic_light_italic": [
      "Comic Neue",
      400,
      "italic"
     ],
     "en_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.9,
    "caps": true,
    "honorifics": true
   }
  },
  "ja": {
   "name": "Japanese",
   "native": "日本語",
   "script": "kana",
   "spaces": false,
   "source": {
    "page_rtl": true,
    "strip_ratio": 0.0,
    "ocr": [
     "manga-ocr",
     "vlm"
    ],
    "honorifics": true
   },
   "target": {
    "direction": "vertical",
    "directions": [
     "auto",
     "vertical",
     "horizontal"
    ],
    "fonts": {
     "ja_antique": "GenEi Antique (the manga dialogue face)",
     "ja_shout": "Dela Gothic One (fat: shouts, titles)",
     "ja_sfx": "Reggae One (rough brush: sound effects)"
    },
    "default_font": "ja_antique",
    "css": {
     "ja_antique": [
      "GenEi Antique v6",
      500,
      "normal"
     ],
     "ja_shout": [
      "Dela Gothic One",
      400,
      "normal"
     ],
     "ja_sfx": [
      "Reggae One",
      400,
      "normal"
     ]
    },
    "size_factor": 1.0,
    "caps": false,
    "honorifics": false
   }
  },
  "ko": {
   "name": "Korean",
   "native": "한국어",
   "script": "hangul",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-ko",
     "vlm"
    ],
    "honorifics": true
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "hand": "Gaegu (handwriting: notes, asides)",
     "hand_bold": "Gaegu Bold (handwriting, bold)",
     "gothic_shipped": "Nanum Gothic Bold (plain; every syllable)",
     "soft_shipped": "Nanum Gothic Regular (thin; every syllable)"
    },
    "default_font": "gothic_shipped",
    "css": {
     "hand": [
      "Gaegu",
      400,
      "normal"
     ],
     "hand_bold": [
      "Gaegu",
      700,
      "normal"
     ],
     "gothic_shipped": [
      "NanumGothic",
      700,
      "normal"
     ],
     "soft_shipped": [
      "NanumGothic",
      400,
      "normal"
     ]
    },
    "size_factor": 1.0,
    "caps": false,
    "honorifics": false
   }
  },
  "pl": {
   "name": "Polish",
   "native": "Polski",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-latin",
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "en_comic": "Comic Neue Bold (comic hand)",
     "en_comic_italic": "Comic Neue Bold Italic (thoughts, emphasis)",
     "en_comic_light": "Comic Neue Regular (thin: whispers)",
     "en_comic_light_italic": "Comic Neue Italic (thin: whispered thoughts)",
     "en_shout": "Bangers (loud: shouts, sound effects)"
    },
    "default_font": "en_comic",
    "css": {
     "en_comic": [
      "Comic Neue",
      700,
      "normal"
     ],
     "en_comic_italic": [
      "Comic Neue",
      700,
      "italic"
     ],
     "en_comic_light": [
      "Comic Neue",
      400,
      "normal"
     ],
     "en_comic_light_italic": [
      "Comic Neue",
      400,
      "italic"
     ],
     "en_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.87,
    "caps": true,
    "honorifics": true
   }
  },
  "pt": {
   "name": "Portuguese",
   "native": "Português",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "en_comic": "Comic Neue Bold (comic hand)",
     "en_comic_italic": "Comic Neue Bold Italic (thoughts, emphasis)",
     "en_comic_light": "Comic Neue Regular (thin: whispers)",
     "en_comic_light_italic": "Comic Neue Italic (thin: whispered thoughts)",
     "en_shout": "Bangers (loud: shouts, sound effects)"
    },
    "default_font": "en_comic",
    "css": {
     "en_comic": [
      "Comic Neue",
      700,
      "normal"
     ],
     "en_comic_italic": [
      "Comic Neue",
      700,
      "italic"
     ],
     "en_comic_light": [
      "Comic Neue",
      400,
      "normal"
     ],
     "en_comic_light_italic": [
      "Comic Neue",
      400,
      "italic"
     ],
     "en_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.9,
    "caps": true,
    "honorifics": true
   }
  },
  "ru": {
   "name": "Russian",
   "native": "Русский",
   "script": "cyrillic",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-ru",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "ru_comic": "Balsamiq Sans Bold (comic hand)",
     "ru_comic_italic": "Balsamiq Sans Bold Italic (thoughts, emphasis)",
     "ru_comic_light": "Balsamiq Sans Regular (thin: whispers)",
     "ru_comic_light_italic": "Balsamiq Sans Italic (thin: whispered thoughts)",
     "ru_shout": "Russo One (fat: shouts)",
     "ja_shout": "Dela Gothic One (fat: shouts, titles)",
     "ja_sfx": "Reggae One (rough brush: sound effects)"
    },
    "default_font": "ru_comic",
    "css": {
     "ru_comic": [
      "Balsamiq Sans",
      700,
      "normal"
     ],
     "ru_comic_italic": [
      "Balsamiq Sans",
      700,
      "italic"
     ],
     "ru_comic_light": [
      "Balsamiq Sans",
      400,
      "normal"
     ],
     "ru_comic_light_italic": [
      "Balsamiq Sans",
      400,
      "italic"
     ],
     "ru_shout": [
      "Russo One",
      400,
      "normal"
     ],
     "ja_shout": [
      "Dela Gothic One",
      400,
      "normal"
     ],
     "ja_sfx": [
      "Reggae One",
      400,
      "normal"
     ]
    },
    "size_factor": 0.9,
    "caps": false,
    "honorifics": true
   }
  },
  "uk": {
   "name": "Ukrainian",
   "native": "Українська",
   "script": "cyrillic",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-cyr",
     "paddle-ru",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "ru_comic": "Balsamiq Sans Bold (comic hand)",
     "ru_comic_italic": "Balsamiq Sans Bold Italic (thoughts, emphasis)",
     "ru_comic_light": "Balsamiq Sans Regular (thin: whispers)",
     "ru_comic_light_italic": "Balsamiq Sans Italic (thin: whispered thoughts)",
     "ru_shout": "Russo One (fat: shouts)",
     "ja_shout": "Dela Gothic One (fat: shouts, titles)",
     "ja_sfx": "Reggae One (rough brush: sound effects)"
    },
    "default_font": "ru_comic",
    "css": {
     "ru_comic": [
      "Balsamiq Sans",
      700,
      "normal"
     ],
     "ru_comic_italic": [
      "Balsamiq Sans",
      700,
      "italic"
     ],
     "ru_comic_light": [
      "Balsamiq Sans",
      400,
      "normal"
     ],
     "ru_comic_light_italic": [
      "Balsamiq Sans",
      400,
      "italic"
     ],
     "ru_shout": [
      "Russo One",
      400,
      "normal"
     ],
     "ja_shout": [
      "Dela Gothic One",
      400,
      "normal"
     ],
     "ja_sfx": [
      "Reggae One",
      400,
      "normal"
     ]
    },
    "size_factor": 0.9,
    "caps": false,
    "honorifics": true
   }
  },
  "vi": {
   "name": "Vietnamese",
   "native": "Tiếng Việt",
   "script": "latin",
   "spaces": true,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "horizontal"
    ],
    "fonts": {
     "vi_comic": "Resource Han Rounded (round, every Vietnamese mark)",
     "vi_comic_light": "LXGW Marker Gothic (thin: whispers, every mark)",
     "vi_shout": "Bangers (loud: shouts, sound effects; every mark)"
    },
    "default_font": "vi_comic",
    "css": {
     "vi_comic": [
      "Resource Han Rounded TW",
      700,
      "normal"
     ],
     "vi_comic_light": [
      "LXGW Marker Gothic",
      400,
      "normal"
     ],
     "vi_shout": [
      "Bangers",
      400,
      "normal"
     ]
    },
    "size_factor": 0.92,
    "caps": true,
    "honorifics": true
   }
  },
  "zh-hans": {
   "name": "Chinese (Simplified)",
   "native": "简体中文",
   "script": "han",
   "spaces": false,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "horizontal",
    "directions": [
     "auto",
     "horizontal",
     "vertical"
    ],
    "fonts": {
     "zhs_round": "Resource Han Rounded CN (round dialogue face)",
     "zh_comic": "LXGW Marker Gothic (marker-pen comic hand)",
     "zhs_brush": "Ma Shan Zheng (brush: sound effects)"
    },
    "default_font": "zhs_round",
    "css": {
     "zhs_round": [
      "Resource Han Rounded CN",
      700,
      "normal"
     ],
     "zh_comic": [
      "LXGW Marker Gothic",
      400,
      "normal"
     ],
     "zhs_brush": [
      "Ma Shan Zheng",
      400,
      "normal"
     ]
    },
    "size_factor": 1.0,
    "caps": false,
    "honorifics": false
   }
  },
  "zh-hant": {
   "name": "Chinese (Traditional)",
   "native": "繁體中文",
   "script": "han",
   "spaces": false,
   "source": {
    "page_rtl": false,
    "strip_ratio": 3.0,
    "ocr": [
     "paddle-en",
     "vlm"
    ],
    "honorifics": false
   },
   "target": {
    "direction": "vertical",
    "directions": [
     "auto",
     "vertical",
     "horizontal"
    ],
    "fonts": {
     "zht_round": "Resource Han Rounded TW (round dialogue face)",
     "zh_comic": "LXGW Marker Gothic (marker-pen comic hand)"
    },
    "default_font": "zht_round",
    "css": {
     "zht_round": [
      "Resource Han Rounded TW",
      700,
      "normal"
     ],
     "zh_comic": [
      "LXGW Marker Gothic",
      400,
      "normal"
     ]
    },
    "size_factor": 1.0,
    "caps": false,
    "honorifics": false
   }
  }
 },
 "faces": [
  {
   "family": "Gaegu",
   "weight": 400,
   "style": "normal",
   "file": "Gaegu-Regular.woff2"
  },
  {
   "family": "Gaegu",
   "weight": 700,
   "style": "normal",
   "file": "Gaegu-Bold.woff2"
  },
  {
   "family": "NanumGothic",
   "weight": 700,
   "style": "normal",
   "file": "NanumGothic-Bold.woff2"
  },
  {
   "family": "NanumGothic",
   "weight": 400,
   "style": "normal",
   "file": "NanumGothic-Regular.woff2"
  },
  {
   "family": "GenEi Antique v6",
   "weight": 500,
   "style": "normal",
   "file": "GenEiAntiqueNv6-M.woff2"
  },
  {
   "family": "Dela Gothic One",
   "weight": 400,
   "style": "normal",
   "file": "DelaGothicOne-Regular.woff2"
  },
  {
   "family": "Reggae One",
   "weight": 400,
   "style": "normal",
   "file": "ReggaeOne-Regular.woff2"
  },
  {
   "family": "Comic Neue",
   "weight": 700,
   "style": "normal",
   "file": "ComicNeue-Bold.woff2"
  },
  {
   "family": "Comic Neue",
   "weight": 700,
   "style": "italic",
   "file": "ComicNeue-BoldItalic.woff2"
  },
  {
   "family": "Comic Neue",
   "weight": 400,
   "style": "normal",
   "file": "ComicNeue-Regular.woff2"
  },
  {
   "family": "Comic Neue",
   "weight": 400,
   "style": "italic",
   "file": "ComicNeue-Italic.woff2"
  },
  {
   "family": "Bangers",
   "weight": 400,
   "style": "normal",
   "file": "Bangers-Regular.woff2"
  },
  {
   "family": "Balsamiq Sans",
   "weight": 700,
   "style": "normal",
   "file": "BalsamiqSans-Bold.woff2"
  },
  {
   "family": "Balsamiq Sans",
   "weight": 700,
   "style": "italic",
   "file": "BalsamiqSans-BoldItalic.woff2"
  },
  {
   "family": "Balsamiq Sans",
   "weight": 400,
   "style": "normal",
   "file": "BalsamiqSans-Regular.woff2"
  },
  {
   "family": "Balsamiq Sans",
   "weight": 400,
   "style": "italic",
   "file": "BalsamiqSans-Italic.woff2"
  },
  {
   "family": "Russo One",
   "weight": 400,
   "style": "normal",
   "file": "RussoOne-Regular.woff2"
  },
  {
   "family": "Resource Han Rounded CN",
   "weight": 700,
   "style": "normal",
   "file": "ResourceHanRoundedCN-Bold.woff2"
  },
  {
   "family": "LXGW Marker Gothic",
   "weight": 400,
   "style": "normal",
   "file": "LXGWMarkerGothic-Regular.woff2"
  },
  {
   "family": "Ma Shan Zheng",
   "weight": 400,
   "style": "normal",
   "file": "MaShanZheng-Regular.woff2"
  },
  {
   "family": "Resource Han Rounded TW",
   "weight": 700,
   "style": "normal",
   "file": "ResourceHanRoundedTW-Bold.woff2"
  }
 ],
 "pairs": [
  [
   "en",
   "de"
  ],
  [
   "en",
   "es"
  ],
  [
   "en",
   "fr"
  ],
  [
   "en",
   "id"
  ],
  [
   "en",
   "it"
  ],
  [
   "en",
   "ja"
  ],
  [
   "en",
   "ko"
  ],
  [
   "en",
   "pl"
  ],
  [
   "en",
   "pt"
  ],
  [
   "en",
   "ru"
  ],
  [
   "en",
   "uk"
  ],
  [
   "en",
   "vi"
  ],
  [
   "en",
   "zh-hans"
  ],
  [
   "en",
   "zh-hant"
  ],
  [
   "de",
   "en"
  ],
  [
   "de",
   "es"
  ],
  [
   "de",
   "fr"
  ],
  [
   "de",
   "id"
  ],
  [
   "de",
   "it"
  ],
  [
   "de",
   "ja"
  ],
  [
   "de",
   "ko"
  ],
  [
   "de",
   "pl"
  ],
  [
   "de",
   "pt"
  ],
  [
   "de",
   "ru"
  ],
  [
   "de",
   "uk"
  ],
  [
   "de",
   "vi"
  ],
  [
   "de",
   "zh-hans"
  ],
  [
   "de",
   "zh-hant"
  ],
  [
   "es",
   "en"
  ],
  [
   "es",
   "de"
  ],
  [
   "es",
   "fr"
  ],
  [
   "es",
   "id"
  ],
  [
   "es",
   "it"
  ],
  [
   "es",
   "ja"
  ],
  [
   "es",
   "ko"
  ],
  [
   "es",
   "pl"
  ],
  [
   "es",
   "pt"
  ],
  [
   "es",
   "ru"
  ],
  [
   "es",
   "uk"
  ],
  [
   "es",
   "vi"
  ],
  [
   "es",
   "zh-hans"
  ],
  [
   "es",
   "zh-hant"
  ],
  [
   "fr",
   "en"
  ],
  [
   "fr",
   "de"
  ],
  [
   "fr",
   "es"
  ],
  [
   "fr",
   "id"
  ],
  [
   "fr",
   "it"
  ],
  [
   "fr",
   "ja"
  ],
  [
   "fr",
   "ko"
  ],
  [
   "fr",
   "pl"
  ],
  [
   "fr",
   "pt"
  ],
  [
   "fr",
   "ru"
  ],
  [
   "fr",
   "uk"
  ],
  [
   "fr",
   "vi"
  ],
  [
   "fr",
   "zh-hans"
  ],
  [
   "fr",
   "zh-hant"
  ],
  [
   "id",
   "en"
  ],
  [
   "id",
   "de"
  ],
  [
   "id",
   "es"
  ],
  [
   "id",
   "fr"
  ],
  [
   "id",
   "it"
  ],
  [
   "id",
   "ja"
  ],
  [
   "id",
   "ko"
  ],
  [
   "id",
   "pl"
  ],
  [
   "id",
   "pt"
  ],
  [
   "id",
   "ru"
  ],
  [
   "id",
   "uk"
  ],
  [
   "id",
   "vi"
  ],
  [
   "id",
   "zh-hans"
  ],
  [
   "id",
   "zh-hant"
  ],
  [
   "it",
   "en"
  ],
  [
   "it",
   "de"
  ],
  [
   "it",
   "es"
  ],
  [
   "it",
   "fr"
  ],
  [
   "it",
   "id"
  ],
  [
   "it",
   "ja"
  ],
  [
   "it",
   "ko"
  ],
  [
   "it",
   "pl"
  ],
  [
   "it",
   "pt"
  ],
  [
   "it",
   "ru"
  ],
  [
   "it",
   "uk"
  ],
  [
   "it",
   "vi"
  ],
  [
   "it",
   "zh-hans"
  ],
  [
   "it",
   "zh-hant"
  ],
  [
   "ja",
   "en"
  ],
  [
   "ja",
   "de"
  ],
  [
   "ja",
   "es"
  ],
  [
   "ja",
   "fr"
  ],
  [
   "ja",
   "id"
  ],
  [
   "ja",
   "it"
  ],
  [
   "ja",
   "ko"
  ],
  [
   "ja",
   "pl"
  ],
  [
   "ja",
   "pt"
  ],
  [
   "ja",
   "ru"
  ],
  [
   "ja",
   "uk"
  ],
  [
   "ja",
   "vi"
  ],
  [
   "ja",
   "zh-hans"
  ],
  [
   "ja",
   "zh-hant"
  ],
  [
   "ko",
   "en"
  ],
  [
   "ko",
   "de"
  ],
  [
   "ko",
   "es"
  ],
  [
   "ko",
   "fr"
  ],
  [
   "ko",
   "id"
  ],
  [
   "ko",
   "it"
  ],
  [
   "ko",
   "ja"
  ],
  [
   "ko",
   "pl"
  ],
  [
   "ko",
   "pt"
  ],
  [
   "ko",
   "ru"
  ],
  [
   "ko",
   "uk"
  ],
  [
   "ko",
   "vi"
  ],
  [
   "ko",
   "zh-hans"
  ],
  [
   "ko",
   "zh-hant"
  ],
  [
   "pl",
   "en"
  ],
  [
   "pl",
   "de"
  ],
  [
   "pl",
   "es"
  ],
  [
   "pl",
   "fr"
  ],
  [
   "pl",
   "id"
  ],
  [
   "pl",
   "it"
  ],
  [
   "pl",
   "ja"
  ],
  [
   "pl",
   "ko"
  ],
  [
   "pl",
   "pt"
  ],
  [
   "pl",
   "ru"
  ],
  [
   "pl",
   "uk"
  ],
  [
   "pl",
   "vi"
  ],
  [
   "pl",
   "zh-hans"
  ],
  [
   "pl",
   "zh-hant"
  ],
  [
   "pt",
   "en"
  ],
  [
   "pt",
   "de"
  ],
  [
   "pt",
   "es"
  ],
  [
   "pt",
   "fr"
  ],
  [
   "pt",
   "id"
  ],
  [
   "pt",
   "it"
  ],
  [
   "pt",
   "ja"
  ],
  [
   "pt",
   "ko"
  ],
  [
   "pt",
   "pl"
  ],
  [
   "pt",
   "ru"
  ],
  [
   "pt",
   "uk"
  ],
  [
   "pt",
   "vi"
  ],
  [
   "pt",
   "zh-hans"
  ],
  [
   "pt",
   "zh-hant"
  ],
  [
   "ru",
   "en"
  ],
  [
   "ru",
   "de"
  ],
  [
   "ru",
   "es"
  ],
  [
   "ru",
   "fr"
  ],
  [
   "ru",
   "id"
  ],
  [
   "ru",
   "it"
  ],
  [
   "ru",
   "ja"
  ],
  [
   "ru",
   "ko"
  ],
  [
   "ru",
   "pl"
  ],
  [
   "ru",
   "pt"
  ],
  [
   "ru",
   "uk"
  ],
  [
   "ru",
   "vi"
  ],
  [
   "ru",
   "zh-hans"
  ],
  [
   "ru",
   "zh-hant"
  ],
  [
   "uk",
   "en"
  ],
  [
   "uk",
   "de"
  ],
  [
   "uk",
   "es"
  ],
  [
   "uk",
   "fr"
  ],
  [
   "uk",
   "id"
  ],
  [
   "uk",
   "it"
  ],
  [
   "uk",
   "ja"
  ],
  [
   "uk",
   "ko"
  ],
  [
   "uk",
   "pl"
  ],
  [
   "uk",
   "pt"
  ],
  [
   "uk",
   "ru"
  ],
  [
   "uk",
   "vi"
  ],
  [
   "uk",
   "zh-hans"
  ],
  [
   "uk",
   "zh-hant"
  ],
  [
   "vi",
   "en"
  ],
  [
   "vi",
   "de"
  ],
  [
   "vi",
   "es"
  ],
  [
   "vi",
   "fr"
  ],
  [
   "vi",
   "id"
  ],
  [
   "vi",
   "it"
  ],
  [
   "vi",
   "ja"
  ],
  [
   "vi",
   "ko"
  ],
  [
   "vi",
   "pl"
  ],
  [
   "vi",
   "pt"
  ],
  [
   "vi",
   "ru"
  ],
  [
   "vi",
   "uk"
  ],
  [
   "vi",
   "zh-hans"
  ],
  [
   "vi",
   "zh-hant"
  ],
  [
   "zh-hans",
   "en"
  ],
  [
   "zh-hans",
   "de"
  ],
  [
   "zh-hans",
   "es"
  ],
  [
   "zh-hans",
   "fr"
  ],
  [
   "zh-hans",
   "id"
  ],
  [
   "zh-hans",
   "it"
  ],
  [
   "zh-hans",
   "ja"
  ],
  [
   "zh-hans",
   "ko"
  ],
  [
   "zh-hans",
   "pl"
  ],
  [
   "zh-hans",
   "pt"
  ],
  [
   "zh-hans",
   "ru"
  ],
  [
   "zh-hans",
   "uk"
  ],
  [
   "zh-hans",
   "vi"
  ],
  [
   "zh-hans",
   "zh-hant"
  ],
  [
   "zh-hant",
   "en"
  ],
  [
   "zh-hant",
   "de"
  ],
  [
   "zh-hant",
   "es"
  ],
  [
   "zh-hant",
   "fr"
  ],
  [
   "zh-hant",
   "id"
  ],
  [
   "zh-hant",
   "it"
  ],
  [
   "zh-hant",
   "ja"
  ],
  [
   "zh-hant",
   "ko"
  ],
  [
   "zh-hant",
   "pl"
  ],
  [
   "zh-hant",
   "pt"
  ],
  [
   "zh-hant",
   "ru"
  ],
  [
   "zh-hant",
   "uk"
  ],
  [
   "zh-hant",
   "vi"
  ],
  [
   "zh-hant",
   "zh-hans"
  ]
 ],
 "sources": [
  "en",
  "de",
  "es",
  "fr",
  "id",
  "it",
  "ja",
  "ko",
  "pl",
  "pt",
  "ru",
  "uk",
  "vi",
  "zh-hans",
  "zh-hant"
 ],
 "default": {
  "src": "ja",
  "dst": "ko"
 },
 "honorifics": [
  "drop",
  "keep"
 ],
 "features": {
  "cloud": true,
  "links": false,
  "uploads": "direct",
  "events": "poll",
  "stop": false,
  "download": false,
  "signin": {
   "provider": "supabase",
   "url": "https://YOUR-PROJECT.supabase.co",
   "key": "YOUR-PUBLISHABLE-KEY",
   "providers": [
    "google"
   ]
  },
  "legal": true,
  "pay": {},
  "crypto": {
   "v": 1,
   "pipeline": null,
   "build": ""
  }
 },
 "limits": {},
 "models": {
  "default": {
   "label": "cloud translator",
   "default": true
  }
 }
};
