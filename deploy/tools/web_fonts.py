# SPDX-License-Identifier: AGPL-3.0-only
"""The web copies of the shipped fonts: fonts/web/<name>.woff2 for every fonts/<name>.ttf, the files the hosted page's
@font-face loads (deploy/worker/build_info.py names them in /api/info's "faces"; deploy/tools/put_fonts.sh puts them into
the site's bucket, the API Worker answers /fonts/<file> with them). The local app and the GPU image keep the .ttf files.

WOFF2 is the same font in a compressed container (Brotli and the format's own table transforms): the font's data and its
name, copyright and licence tables are kept, no WOFF metadata block is added and nothing is left out (no subsetting), so
each copy stays the font as published under the SIL Open Font License, its Reserved Font Names allowed (read 2026-12-19:
openfontlicense.org, "Webfonts and Reserved Font Names": a WOFF / WOFF2 version keeps the font's name when the font
data is unchanged except for the compression and the WOFF metadata is omitted or complete; subsetting would make a
Modified Version). All 21 come to about 20 MB instead of 55 MB; a sample's Korean lettering font is 364 KB instead of
2 MB (557 KB as the network compressed the .ttf).

    python deploy/tools/web_fonts.py           # makes the copies that are missing or not made from their .ttf
                                               # (needs fontTools and brotli: pip install fonttools brotli)
    python deploy/tools/web_fonts.py --check   # every .ttf has its copy, made from it; no copy without its .ttf
                                               # (the Python standard library only)

fonts/web/MADE_FROM.txt records, per copy, the SHA-256 of the .ttf it was made from and its own. --check compares both
(a .ttf replaced without making its copy again fails, and so does put_fonts.sh, which runs this check before it uploads
anything) and reads each copy's WOFF2 header and table directory (nothing is decompressed): the .ttf's tables, each with
the .ttf's length (the glyph data's own two, glyf and loca, are laid out again by the format: their lengths may differ),
no metadata or private block. A font's bytes never change under its name (browsers and the Worker's cache keep each
answer a year): a changed font gets a new file name.
"""
import argparse
import hashlib
import os
import struct
import sys

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
FONTS = os.path.join(REPO, "fonts")
WEB = os.path.join(FONTS, "web")
RECORD = "MADE_FROM.txt"
RECORD_HEAD = ("# Written by deploy/tools/web_fonts.py (do not edit by hand): <copy> <SHA-256 of the fonts/ file it was made "
               "from> <SHA-256 of the copy>\n")

# WOFF2's known table tags, in the order of their flag values 0-62 (W3C WOFF2, 5.1 "Known Table Tags")
KNOWN = ("cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT "
         "VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar "
         "fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill")
KNOWN_TAGS = [KNOWN[i:i + 4] for i in range(0, len(KNOWN), 5)]
DROPPED = {"DSIG"}             # left out by the format's rules (a signature no longer matches the transformed font)
RELAID = {"glyf", "loca"}      # laid out again (each glyph on a 4-byte boundary): same glyphs, maybe another length


def web_name(name):
    """fonts/<name>'s web copy's file name: NanumGothic-Regular.ttf -> NanumGothic-Regular.woff2."""
    return os.path.splitext(name)[0] + ".woff2"


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def sfnt_tables(data):
    """A .ttf / .otf's tables -> (sfnt version, {tag: length}). ValueError when it is not one."""
    if len(data) < 12:
        raise ValueError("too short for a font")
    version, n = struct.unpack(">IH", data[:6])
    if version not in (0x00010000, 0x4F54544F, 0x74727565):   # TrueType, 'OTTO', 'true'
        raise ValueError("not a TrueType / OpenType font")
    if len(data) < 12 + 16 * n:
        raise ValueError("its table directory is cut off")
    out = {}
    for i in range(n):
        tag, _sum, _off, length = struct.unpack(">4sIII", data[12 + 16 * i:28 + 16 * i])
        out[tag.decode("latin-1")] = length
    return version, out


def _base128(data, pos):
    """WOFF2's UIntBase128 at `pos` -> (value, next pos)."""
    v = 0
    for i in range(5):
        if pos >= len(data):
            raise ValueError("its table directory is cut off")
        b = data[pos]
        pos += 1
        if i == 0 and b == 0x80:
            raise ValueError("a length with a leading zero")
        v = (v << 7) | (b & 0x7F)
        if not b & 0x80:
            return v, pos
    raise ValueError("a length longer than five bytes")


def woff2_tables(data):
    """A WOFF2 file's header and table directory (read, not decompressed) -> (flavor, {tag: original length},
    metadata block length, private block length). ValueError when it is not one."""
    if len(data) < 48 or data[:4] != b"wOF2":
        raise ValueError("not a WOFF2 file")
    (_sig, flavor, length, n, _res, _sfnt, _comp, _maj, _min, _moff, mlen, _morig, _poff,
     plen) = struct.unpack(">4sIIHHIIHHIIIII", data[:48])
    if length != len(data):
        raise ValueError(f"its header says {length} bytes, the file has {len(data)}")
    pos, out = 48, {}
    for _ in range(n):
        if pos >= len(data):
            raise ValueError("its table directory is cut off")
        flags = data[pos]
        pos += 1
        if flags & 0x3F == 0x3F:
            tag = data[pos:pos + 4].decode("latin-1")
            pos += 4
        else:
            tag = KNOWN_TAGS[flags & 0x3F]
        orig, pos = _base128(data, pos)
        version = flags >> 6
        if (tag in RELAID and version == 0) or (tag not in RELAID and version != 0):
            _, pos = _base128(data, pos)   # transformLength
        out[tag] = orig
    return flavor, out, mlen, plen


def compare(ttf_bytes, woff2_bytes):
    """Why a web copy's header and table directory are not those of its .ttf in WOFF2 form -> "" when they are."""
    try:
        version, tables = sfnt_tables(ttf_bytes)
    except ValueError as e:
        return f"the font: {e}"
    try:
        flavor, got, mlen, plen = woff2_tables(woff2_bytes)
    except ValueError as e:
        return f"the copy: {e}"
    want = {t: n for t, n in tables.items() if t not in DROPPED}
    if flavor != version:
        return "another kind of font (its flavor)"
    if mlen or plen:
        return "it has a WOFF metadata or private block (the copy must hold the font only)"
    diff = sorted(t for t in set(got) | set(want) if t not in got or t not in want or (t not in RELAID and got[t] != want[t]))
    if diff:
        return "other tables than the font's: " + ", ".join(f"{t} {got.get(t)} / {want.get(t)}" for t in diff[:6])
    return ""


def shipped(fonts=FONTS):
    """The shipped font files' names (fonts/*.ttf and *.otf), sorted."""
    return sorted(n for n in os.listdir(fonts) if n.lower().endswith((".ttf", ".otf")) and os.path.isfile(os.path.join(fonts, n)))


def read_record(web=WEB):
    """fonts/web/MADE_FROM.txt -> {copy: (font's sha256, copy's sha256)} ({} when there is none)."""
    out = {}
    p = os.path.join(web, RECORD)
    if os.path.isfile(p):
        with open(p, encoding="utf-8") as f:
            for line in f:
                parts = line.split()
                if len(parts) == 3 and not line.startswith("#"):
                    out[parts[0]] = (parts[1], parts[2])
    return out


def check_one(name, record, fonts=FONTS, web=WEB):
    """Why fonts/<name>'s copy is not current -> "" when it is."""
    w = web_name(name)
    p = os.path.join(web, w)
    if not os.path.isfile(p):
        return "missing"
    if w not in record:
        return f"not in {RECORD}"
    src_sum, own_sum = record[w]
    if sha256(os.path.join(fonts, name)) != src_sum:
        return f"made from another fonts/{name} than the one there now (make it again)"
    if sha256(p) != own_sum:
        return f"not the file {RECORD} records (changed after it was made)"
    with open(os.path.join(fonts, name), "rb") as f1, open(p, "rb") as f2:
        return compare(f1.read(), f2.read())


def check(fonts=FONTS, web=WEB):
    """Every shipped font's copy is there, current and recorded; nothing else is there -> [problem lines]."""
    names = shipped(fonts)
    record = read_record(web)
    bad = [f"fonts/web/{web_name(n)}: {why}" for n in names for why in [check_one(n, record, fonts, web)] if why]
    own = {web_name(n) for n in names}
    if os.path.isdir(web):
        for w in sorted(os.listdir(web)):
            if w not in own and w != RECORD:
                bad.append(f"fonts/web/{w}: no fonts/ file of its name (left over, or not a web copy)")
    for w in sorted(set(record) - own):
        bad.append(f"fonts/web/{RECORD}: names {w}, the copy of no fonts/ file")
    return bad


def make(fonts=FONTS, web=WEB):
    """Makes the copies that are missing or not current (fontTools + brotli) and writes the record -> [names made]."""
    try:
        import brotli  # noqa: F401  (fontTools' WOFF2 writer needs it)
        from fontTools.ttLib import woff2
    except ImportError:
        sys.exit("refused: making WOFF2 needs fontTools and brotli (pip install fonttools brotli); --check needs neither")
    os.makedirs(web, exist_ok=True)
    record, made = read_record(web), []
    for n in shipped(fonts):
        if not check_one(n, record, fonts, web):
            continue
        src, dst = os.path.join(fonts, n), os.path.join(web, web_name(n))
        part = dst + ".part"
        woff2.compress(src, part)
        with open(src, "rb") as f1, open(part, "rb") as f2:
            why = compare(f1.read(), f2.read())
        if why:
            os.remove(part)
            sys.exit(f"FAILED: the copy made of fonts/{n}: {why}")
        os.replace(part, dst)
        record[web_name(n)] = (sha256(src), sha256(dst))
        made.append(web_name(n))
    own = {web_name(n) for n in shipped(fonts)}
    with open(os.path.join(web, RECORD), "w", encoding="utf-8") as f:
        f.write(RECORD_HEAD + "".join(f"{w} {s} {o}\n" for w, (s, o) in sorted(record.items()) if w in own))
    return made


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check", action="store_true", help="check the copies only (the Python standard library only)")
    a = ap.parse_args(argv)
    if not a.check:
        made = make()
        print(f"made {len(made)}: " + ", ".join(made) if made else "made none: every copy was there and current")
    bad = check()
    for line in bad:
        print("FAIL " + line)
    names = shipped()
    if not bad:
        total = sum(os.path.getsize(os.path.join(WEB, web_name(n))) for n in names)
        print(f"ok   {len(names)} fonts, each with its WOFF2 copy in fonts/web/ ({total} bytes)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
