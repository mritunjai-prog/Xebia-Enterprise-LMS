#!/usr/bin/env python3
"""
Build: Xebia Learning Management System — Summer Internship presentation.
17 slides, 16:9, animated (entrance effects + fade transitions), speaker notes.
Run:  python3 assets/ppt/build_ppt.py
"""
import os
from itertools import count

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.util import Emu, Inches, Pt

# ----------------------------------------------------------------------------
# Palette / typography
# ----------------------------------------------------------------------------
INK        = RGBColor(0x0F, 0x17, 0x2A)   # dark navy
INK_SOFT   = RGBColor(0x1E, 0x29, 0x3B)
TEAL       = RGBColor(0x01, 0xAC, 0x9F)   # brand teal
TEAL_DARK  = RGBColor(0x02, 0x7A, 0x70)
TEAL_SOFT  = RGBColor(0xE6, 0xF7, 0xF5)
TEAL_BRIGHT= RGBColor(0x2D, 0xD4, 0xBF)   # for dark backgrounds
ORANGE     = RGBColor(0xFF, 0x62, 0x00)
ORANGE_SOFT= RGBColor(0xFF, 0xF1, 0xE6)
PURPLE     = RGBColor(0x6C, 0x1D, 0x5F)
PURPLE_SOFT= RGBColor(0xF6, 0xEC, 0xF4)
SLATE      = RGBColor(0x47, 0x55, 0x69)
MUTED      = RGBColor(0x94, 0xA3, 0xB8)
LIGHT      = RGBColor(0xF8, 0xFA, 0xFC)
WHITE      = RGBColor(0xFF, 0xFF, 0xFF)
CARD       = RGBColor(0xE2, 0xE8, 0xF0)
RED        = RGBColor(0xE1, 0x1D, 0x48)
GREEN      = RGBColor(0x05, 0x96, 0x69)

FONT = "Segoe UI"

SW, SH = 13.333, 7.5          # slide size (inches)
MX     = 0.55                 # side margin
CW     = SW - 2 * MX          # content width = 12.233

HERE = os.path.dirname(os.path.abspath(__file__))
TITLE_BG = os.path.join(HERE, "title_bg.png")
DEMO_BG  = os.path.join(HERE, "demo_bg.png")
OUT      = os.path.join(HERE, "Xebia_LMS_Presentation_Mritunjai.pptx")

# ----------------------------------------------------------------------------
# Low-level helpers
# ----------------------------------------------------------------------------

def _set_spc(run, hundredths_pt=200):
    """Letter-spacing (PowerPoint rPr@spc)."""
    run._r.get_or_add_rPr().set("spc", str(hundredths_pt))


def tb(slide, x, y, w, h, lines, size=13, color=INK, bold=False,
       align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, font=FONT,
       line_spacing=1.12, space_after=0, spc=None, italic=False):
    """Simple text box. `lines` = str (\n split) or list[str]."""
    shape = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = shape.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    if isinstance(lines, str):
        lines = lines.split("\n")
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        if space_after:
            p.space_after = Pt(space_after)
        r = p.add_run()
        r.text = line
        r.font.name = font
        r.font.size = Pt(size)
        r.font.bold = bold
        r.font.italic = italic
        r.font.color.rgb = color
        if spc:
            _set_spc(r, spc)
    return shape


def bullets(slide, x, y, w, h, items, size=12.5, color=SLATE, gap=7,
            bullet="•  ", bold_head=False, line_spacing=1.14):
    """Bulleted list in one text box."""
    shape = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = shape.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.line_spacing = line_spacing
        p.space_after = Pt(gap)
        r = p.add_run()
        r.text = f"{bullet}{item}"
        r.font.name = FONT
        r.font.size = Pt(size)
        r.font.color.rgb = color
        r.font.bold = bold_head
    return shape


def rrect(slide, x, y, w, h, fill=WHITE, line=None, radius=0.08, line_w=1.0):
    sp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE,
                                Inches(x), Inches(y), Inches(w), Inches(h))
    try:
        sp.adjustments[0] = radius
    except Exception:
        pass
    if fill is None:
        sp.fill.background()
    else:
        sp.fill.solid()
        sp.fill.fore_color.rgb = fill
    if line is None:
        sp.line.fill.background()
    else:
        sp.line.color.rgb = line
        sp.line.width = Pt(line_w)
    sp.shadow.inherit = False
    sp.text_frame.text = ""
    return sp


def rect(slide, x, y, w, h, fill=TEAL, line=None):
    sp = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE,
                                Inches(x), Inches(y), Inches(w), Inches(h))
    if fill is None:
        sp.fill.background()
    else:
        sp.fill.solid()
        sp.fill.fore_color.rgb = fill
    if line is None:
        sp.line.fill.background()
    else:
        sp.line.color.rgb = line
        sp.line.width = Pt(1)
    sp.shadow.inherit = False
    return sp


def oval(slide, x, y, d, fill=TEAL, line=None, dh=None):
    sp = slide.shapes.add_shape(MSO_SHAPE.OVAL,
                                Inches(x), Inches(y), Inches(d), Inches(dh or d))
    if fill is None:
        sp.fill.background()
    else:
        sp.fill.solid()
        sp.fill.fore_color.rgb = fill
    if line is None:
        sp.line.fill.background()
    else:
        sp.line.color.rgb = line
        sp.line.width = Pt(1.5)
    sp.shadow.inherit = False
    return sp


def shape(slide, kind, x, y, w, h, fill=TEAL, line=None):
    sp = slide.shapes.add_shape(kind, Inches(x), Inches(y), Inches(w), Inches(h))
    if fill is None:
        sp.fill.background()
    else:
        sp.fill.solid()
        sp.fill.fore_color.rgb = fill
    if line is None:
        sp.line.fill.background()
    else:
        sp.line.color.rgb = line
        sp.line.width = Pt(1)
    sp.shadow.inherit = False
    return sp


def fit_text(sp, lines, size=12, color=WHITE, bold=True, align=PP_ALIGN.CENTER,
             anchor=MSO_ANCHOR.MIDDLE, line_spacing=1.05, font=FONT, spc=None):
    """Put text inside an existing autoshape."""
    tf = sp.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.06)
    tf.margin_top = tf.margin_bottom = Inches(0.02)
    tf.vertical_anchor = anchor
    if isinstance(lines, str):
        lines = lines.split("\n")
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        r = p.add_run()
        r.text = line
        r.font.name = font
        r.font.size = Pt(size)
        r.font.bold = bold
        r.font.color.rgb = color
        if spc:
            _set_spc(r, spc)
    return sp


def pic_cover(slide, path, x=0, y=0, w=SW, h=SH):
    return slide.shapes.add_picture(path, Inches(x), Inches(y),
                                    Inches(w), Inches(h))


def notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


# ----------------------------------------------------------------------------
# Slide chrome
# ----------------------------------------------------------------------------

def tricolor_bar(slide):
    seg = SW / 3
    rect(slide, 0, 0, seg, 0.07, TEAL)
    rect(slide, seg, 0, seg, 0.07, ORANGE)
    rect(slide, seg * 2, 0, seg, 0.07, PURPLE)


def footer(slide, page, total=17, label="Mritunjai Singh  ·  23CS002773  ·  Summer Internship 2026"):
    tb(slide, MX, 7.08, 8.5, 0.26, label, size=9, color=MUTED)
    tb(slide, SW - MX - 2.0, 7.08, 2.0, 0.26, f"{page} / {total}",
       size=9, color=MUTED, align=PP_ALIGN.RIGHT)


def header(slide, title, subtitle=None, eyebrow="XEBIA LMS  ·  INTERNSHIP REPORT"):
    """Standard content-slide header. Returns list of header shapes."""
    tricolor_bar(slide)
    parts = []
    eb = tb(slide, MX, 0.30, 8.0, 0.26, eyebrow, size=10, color=TEAL,
            bold=True, spc=220)
    ti = tb(slide, MX, 0.56, 12.1, 0.62, title, size=27, color=INK, bold=True)
    parts += [eb, ti]
    y = 1.20
    if subtitle:
        sub = tb(slide, MX, y, 12.1, 0.36, subtitle, size=13, color=SLATE)
        parts.append(sub)
        y = 1.56
    div = rect(slide, MX, y + 0.06, CW, 0.018, CARD)
    parts.append(div)
    footer(slide, header.page)
    header.page += 1
    return parts


header.page = 2  # slide 1 is the title page


# ----------------------------------------------------------------------------
# Animation XML injection
# ----------------------------------------------------------------------------

P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"
A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"

KIND_META = {
    # kind: (presetID, presetSubtype, builder)
    "fade": (10, 0),
    "flyB": (2, 4),    # fly in from bottom
    "flyL": (2, 8),    # fly in from left
    "flyR": (2, 2),    # fly in from right
}


def _effect_xml(spid, kind, delay, node, ids):
    eff_id = next(ids)
    set_id = next(ids)
    beh_id = next(ids)
    preset_id, subtype = KIND_META[kind]
    set_part = (
        f'<p:set>'
        f'<p:cBhvr>'
        f'<p:cTn id="{set_id}" dur="1" fill="hold">'
        f'<p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
        f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl>'
        f'<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>'
        f'</p:cBhvr>'
        f'<p:to><p:strVal val="visible"/></p:to>'
        f'</p:set>'
    )
    if kind == "fade":
        beh = (
            f'<p:animEffect transition="in" filter="fade">'
            f'<p:cBhvr>'
            f'<p:cTn id="{beh_id}" dur="500"/>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl>'
            f'</p:cBhvr>'
            f'</p:animEffect>'
        )
    else:
        attr, v0 = {
            "flyB": ("ppt_y", "1+#ppt_h/2"),
            "flyL": ("ppt_x", "0-#ppt_w/2"),
            "flyR": ("ppt_x", "1+#ppt_w/2"),
        }[kind]
        beh = (
            f'<p:anim calcmode="lin" valueType="num">'
            f'<p:cBhvr additive="base">'
            f'<p:cTn id="{beh_id}" dur="500" fill="hold"/>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl>'
            f'<p:attrNameLst><p:attrName>{attr}</p:attrName></p:attrNameLst>'
            f'</p:cBhvr>'
            f'<p:tavLst>'
            f'<p:tav tm="0"><p:val><p:strVal val="{v0}"/></p:val></p:tav>'
            f'<p:tav tm="100000"><p:val><p:strVal val="#{attr}"/></p:val></p:tav>'
            f'</p:tavLst>'
            f'</p:anim>'
        )
    return (
        f'<p:par><p:cTn id="{eff_id}" presetID="{preset_id}" presetClass="entr" '
        f'presetSubtype="{subtype}" fill="hold" grpId="0" nodeType="{node}">'
        f'<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst>'
        f'<p:childTnLst>{set_part}{beh}</p:childTnLst>'
        f'</p:cTn></p:par>'
    )


def build_timing_xml(groups):
    """
    groups: list of dicts {auto: bool, fx: [(spid, kind, delay_ms), ...]}
    One click/auto gate per group; effects cascade by delay.
    """
    ids = count(5)  # 1=tmRoot 2=mainSeq 3=gate 4=level-2 (allocated below)
    gates = []
    for g in groups:
        gate_id = next(ids)
        l2_id = next(ids)
        cond = '<p:cond delay="0"/>' if g.get("auto") else '<p:cond delay="indefinite"/>'
        fx_xml = []
        for i, (spid, kind, delay) in enumerate(g["fx"]):
            node = "clickEffect" if i == 0 else "withEffect"
            fx_xml.append(_effect_xml(spid, kind, delay, node, ids))
        gates.append(
            f'<p:par><p:cTn id="{gate_id}" fill="hold">'
            f'<p:stCondLst>{cond}</p:stCondLst>'
            f'<p:childTnLst>'
            f'<p:par><p:cTn id="{l2_id}" fill="hold">'
            f'<p:stCondLst><p:cond delay="0"/></p:stCondLst>'
            f'<p:childTnLst>{"".join(fx_xml)}</p:childTnLst>'
            f'</p:cTn></p:par>'
            f'</p:childTnLst></p:cTn></p:par>'
        )
    xml = (
        f'<p:timing xmlns:p="{P_NS}" xmlns:a="{A_NS}">'
        f'<p:tnLst>'
        f'<p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">'
        f'<p:childTnLst>'
        f'<p:seq concurrent="1" nextAc="seek">'
        f'<p:cTn id="2" dur="indefinite" nodeType="mainSeq">'
        f'<p:childTnLst>{"".join(gates)}</p:childTnLst>'
        f'</p:cTn>'
        f'<p:prevCondLst><p:cond evt="onPrev" delay="0">'
        f'<p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
        f'<p:nextCondLst><p:cond evt="onNext" delay="0">'
        f'<p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>'
        f'</p:seq>'
        f'</p:childTnLst></p:cTn></p:par>'
        f'</p:tnLst>'
        f'</p:timing>'
    )
    return xml


TRANSITION_XML = (
    f'<p:transition xmlns:p="{P_NS}" xmlns:a="{A_NS}" spd="med">'
    f'<p:fade/></p:transition>'
)


class Deck:
    """Accumulates animation groups per slide, injects at save-time."""

    def __init__(self):
        self.prs = Presentation()
        self.prs.slide_width = Inches(SW)
        self.prs.slide_height = Inches(SH)
        self._fx = {}        # slide -> list of groups
        self._pending = {}   # slide -> current group buffer

    @staticmethod
    def _key(slide):
        return id(slide._element)

    def new_slide(self):
        s = self.prs.slides.add_slide(self.prs.slide_layouts[6])
        k = self._key(s)
        self._fx[k] = []
        self._pending[k] = None
        return s

    def fx(self, slide, shapes, kind="fade", delay=0, group=None, auto=True):
        """Queue entrance effect. group=None -> join current/new group."""
        flat = []

        def _walk(items):
            if items is None:
                return
            if isinstance(items, (list, tuple)):
                for it in items:
                    _walk(it)
            else:
                flat.append(items)

        _walk(shapes)
        spids = [sh.shape_id for sh in flat if hasattr(sh, "shape_id")]
        if not spids:
            return
        k = self._key(slide)
        if group is None:
            # attach to an open auto group or open a new one
            if self._pending.get(k) is None:
                g = {"auto": auto, "fx": []}
                self._fx[k].append(g)
                self._pending[k] = g
            g = self._pending[k]
        else:
            g = group
        for spid in spids:
            g["fx"].append((spid, kind, int(delay)))

    def close_group(self, slide):
        self._pending[self._key(slide)] = None

    def finish_slide(self, slide):
        """One auto gate per slide (cascade already in delays) + fade transition."""
        k = self._key(slide)
        groups = [g for g in self._fx.get(k, []) if g["fx"]]
        el = slide._element
        el.append(parse_xml(TRANSITION_XML))
        if groups:
            # merge all queued groups into a single auto gate (delays preserved)
            merged = {"auto": True, "fx": []}
            for g in groups:
                merged["fx"].extend(g["fx"])
            el.append(parse_xml(build_timing_xml([merged])))
        self._fx[k] = []
        self._pending[k] = None

    def save(self, path):
        # finalize every slide (inject timing + transition) before saving
        for slide in list(self.prs.slides):
            if self._fx.get(self._key(slide)) or self._pending.get(self._key(slide)):
                self.finish_slide(slide)
        self.prs.save(path)


# ----------------------------------------------------------------------------
# Composite components (return list of shapes)
# ----------------------------------------------------------------------------

def stat_tile(slide, x, y, w, h, number, label, accent=TEAL):
    card = rrect(slide, x, y, w, h, WHITE, CARD, radius=0.10)
    bar = rect(slide, x + 0.25, y + 0.22, 0.5, 0.05, accent)
    num = tb(slide, x + 0.25, y + 0.34, w - 0.5, 0.72, number, size=33,
             color=accent, bold=True)
    lab = tb(slide, x + 0.25, y + 1.06, w - 0.5, 0.5, label, size=11.5,
             color=SLATE, line_spacing=1.08)
    return [card, bar, num, lab]


def feature_card(slide, x, y, w, h, num, title, body, accent=TEAL):
    card = rrect(slide, x, y, w, h, WHITE, CARD, radius=0.09)
    badge = oval(slide, x + 0.24, y + 0.24, 0.44, accent)
    fit_text(badge, num, size=13, color=WHITE, bold=True)
    t = tb(slide, x + 0.80, y + 0.28, w - 1.05, 0.4, title, size=14,
           color=INK, bold=True)
    b = tb(slide, x + 0.24, y + 0.82, w - 0.48, h - 1.0, body, size=11.5,
           color=SLATE, line_spacing=1.16)
    return [card, badge, t, b]


def portal_card(slide, x, y, w, h, letter, name, tagline, items, accent, soft):
    card = rrect(slide, x, y, w, h, WHITE, CARD, radius=0.07)
    head = rrect(slide, x, y, w, 1.05, accent, None, radius=0.07)
    # square-off the bottom of the rounded header
    mask = rect(slide, x, y + 0.55, w, 0.5, accent)
    circ = oval(slide, x + 0.28, y + 0.24, 0.58, WHITE)
    fit_text(circ, letter, size=20, color=accent, bold=True)
    nm = tb(slide, x + 1.02, y + 0.24, w - 1.2, 0.34, name, size=17,
            color=WHITE, bold=True)
    tg = tb(slide, x + 1.02, y + 0.60, w - 1.2, 0.3, tagline, size=10.5,
            color=WHITE)
    bl = bullets(slide, x + 0.3, y + 1.3, w - 0.6, h - 1.5, items,
                 size=12, color=SLATE, gap=8)
    return [card, head, mask, circ, nm, tg, bl]


def check_row(slide, x, y, w, text, good=True, size=12.5, h=0.34):
    c = GREEN if good else RED
    mark = oval(slide, x, y, h, c)
    fit_text(mark, "✓" if good else "✗", size=13, color=WHITE, bold=True)
    t = tb(slide, x + h + 0.14, y + 0.03, w - h - 0.14, h, text,
           size=size, color=INK_SOFT, anchor=MSO_ANCHOR.TOP)
    return [mark, t]


def step_card(slide, x, y, w, h, n, title, body, accent=TEAL):
    card = rrect(slide, x, y, w, h, WHITE, CARD, radius=0.09)
    circ = oval(slide, x + 0.24, y + 0.24, 0.5, accent)
    fit_text(circ, str(n), size=15, color=WHITE, bold=True)
    t = tb(slide, x + 0.86, y + 0.30, w - 1.1, 0.4, title, size=13.5,
           color=INK, bold=True)
    b = tb(slide, x + 0.24, y + 0.86, w - 0.48, h - 1.0, body, size=11.5,
           color=SLATE, line_spacing=1.15)
    return [card, circ, t, b]


def chip(slide, x, y, w, h, text, fill=TEAL_SOFT, color=TEAL_DARK, size=11.5,
         bold=True, line=None):
    c = rrect(slide, x, y, w, h, fill, line, radius=0.30)
    fit_text(c, text, size=size, color=color, bold=bold)
    return c


def note_strip(slide, x, y, w, h, text, fill=TEAL_SOFT, color=TEAL_DARK,
               size=11.5, bold=True, align=PP_ALIGN.CENTER):
    s = rrect(slide, x, y, w, h, fill, None, radius=0.16)
    fit_text(s, text, size=size, color=color, bold=bold, align=align)
    return s


# ============================================================================
# DECK
# ============================================================================
deck = Deck()
A = deck.fx   # shorthand

# ---------------------------------------------------------------- Slide 1 ---
s = deck.new_slide()
bg = pic_cover(s, TITLE_BG)
# darken left side a touch for text contrast
veil = rect(s, 0, 0, 7.9, SH, INK)
veil.fill.fore_color.rgb = INK
try:
    from pptx.oxml.ns import qn as _qn
    # 45% transparency on the veil
    solid = veil.fill._xPr.find(_qn("a:solidFill"))
    srgb = solid.find(_qn("a:srgbClr"))
    alpha = parse_xml(f'<a:alpha xmlns:a="{A_NS}" val="55000"/>')
    srgb.append(alpha)
except Exception:
    pass

eb = tb(s, 0.9, 1.45, 8.0, 0.3, "SUMMER INTERNSHIP REPORT  ·  2026",
        size=13, color=TEAL_BRIGHT, bold=True, spc=280)
ti = tb(s, 0.9, 1.9, 9.6, 1.6, "Xebia Learning\nManagement System",
        size=44, color=WHITE, bold=True, line_spacing=1.02)
accent = rect(s, 0.92, 3.62, 1.4, 0.06, TEAL)
sub = tb(s, 0.9, 3.9, 8.6, 1.0,
         "A full-stack, role-based web platform that manages the complete "
         "learning lifecycle — courses, batches, assessments, results and "
         "analytics — in one place.",
         size=15, color=RGBColor(0xCB, 0xD5, 0xE1), line_spacing=1.3)

card = rrect(s, 0.9, 5.25, 7.2, 1.35, RGBColor(0x11, 0x1C, 0x33),
             RGBColor(0x1E, 0x3A, 0x4A), radius=0.10)
card_bar = rect(s, 0.9, 5.45, 0.07, 0.95, TEAL)
n1 = tb(s, 1.2, 5.45, 4.0, 0.4, "Mritunjai Singh", size=18, color=WHITE, bold=True)
n2 = tb(s, 1.2, 5.86, 6.6, 0.6,
        "Roll No. 23CS002773  ·  Product Intern & Team Lead\nXebia  ·  1 June – 31 July 2026",
        size=12, color=MUTED, line_spacing=1.25)

A(s, [eb], "fade", 100)
A(s, [ti], "flyB", 450)
A(s, [accent, sub], "fade", 1100)
A(s, [card, card_bar, n1, n2], "flyL", 1650)
deck.close_group(s)
notes(s, "GOOD MORNING everyone. I am Mritunjai Singh, Product Intern and Team Lead at Xebia. "
         "Over two months — June and July 2026 — my team and I built the Xebia Learning Management System. "
         "It is a full-stack web platform that connects every learning activity of the organisation in one place. "
         "In the next six minutes I will show you the problem, our approach, how the system works, and a live demo. "
         "(Slide time: ~20 seconds.)")

# ---------------------------------------------------------------- Slide 2 ---
s = deck.new_slide()
h = header(s, "Contents", "What I will cover in the next six minutes")
agenda = [
    ("01", "Problem & Objectives", "Why this project was needed", TEAL),
    ("02", "Literature Review", "Existing LMS tools and their gaps", ORANGE),
    ("03", "Methodology", "How we built it, step by step", PURPLE),
    ("04", "System & Implementation", "Architecture, security, features", TEAL),
    ("05", "Results", "What we delivered — with numbers", ORANGE),
    ("06", "Demo & Conclusion", "Live working + future scope", PURPLE),
]
gx = [MX, MX + 4.19, MX + 8.38]
gy = [2.0, 4.25]
groups = []
for i, (num, t, d, col) in enumerate(agenda):
    x, y = gx[i % 3], gy[i // 3]
    card = rrect(s, x, y, 3.85, 1.9, WHITE, CARD, radius=0.09)
    bar = rect(s, x, y, 3.85, 0.09, col)
    n = tb(s, x + 0.28, y + 0.30, 1.4, 0.6, num, size=26, color=col, bold=True)
    t_ = tb(s, x + 0.28, y + 0.92, 3.3, 0.4, t, size=14.5, color=INK, bold=True)
    d_ = tb(s, x + 0.28, y + 1.32, 3.3, 0.4, d, size=11, color=SLATE)
    groups.append([card, bar, n, t_, d_])
A(s, h, "fade", 0)
for i, g in enumerate(groups):
    A(s, g, "flyB", 350 + i * 300)
deck.close_group(s)
notes(s, "Here is our plan. First the problem and objectives, then a short literature review of existing "
         "learning tools, our development methodology, the actual system — architecture, security and features — "
         "then the results with real numbers, and finally a live demo and conclusion. "
         "(Slide time: ~15 seconds.)")

# ---------------------------------------------------------------- Slide 3 ---
s = deck.new_slide()
h = header(s, "Problem Statement",
           "Training data was scattered across many separate tools")

left = rrect(s, MX, 1.85, 6.0, 4.3, WHITE, CARD, radius=0.07)
lt = tb(s, MX + 0.3, 2.1, 5.4, 0.4, "What goes wrong today", size=15,
        color=INK, bold=True)
lb = bullets(s, MX + 0.3, 2.6, 5.4, 3.3, [
    "Course files, batches and results sit in different places",
    "Trainers re-enter the same data again and again",
    "Students cannot see their progress clearly",
    "Slow evaluation and delayed feedback for learners",
    "No single view for managers to monitor outcomes",
], size=12.5, color=SLATE, gap=10)

# right: fragmented tools -> one platform
tools = ["Spreadsheets", "Web Forms", "Chat Groups",
         "PDF Folders", "Manual Grading", "Email Lists"]
tx = [7.0, 10.0]
tool_shapes = []
for i, t_ in enumerate(tools):
    x = tx[i % 2]
    y = 1.85 + (i // 2) * 0.72
    c = rrect(s, x, y, 2.75, 0.58, RGBColor(0xFE, 0xF2, 0xF2),
              RGBColor(0xFE, 0xC7, 0xC7), radius=0.22)
    fit_text(c, f"✗   {t_}", size=12, color=RED, bold=True)
    tool_shapes.append(c)

arr = shape(s, MSO_SHAPE.DOWN_ARROW, 8.95, 4.12, 0.8, 0.55, TEAL)
arr_t = tb(s, 9.9, 4.2, 2.6, 0.4, "needs one\nconnected system",
           size=10.5, color=TEAL_DARK, bold=True, line_spacing=1.05)

unified = rrect(s, 7.0, 4.85, 5.73, 1.3, INK, None, radius=0.10)
ut1 = tb(s, 7.0, 5.05, 5.73, 0.4, "ONE ENTERPRISE LMS", size=17,
         color=TEAL_BRIGHT, bold=True, align=PP_ALIGN.CENTER, spc=200)
ut2 = tb(s, 7.0, 5.5, 5.73, 0.4, "Admin  ·  Trainer  ·  Student",
         size=13, color=WHITE, align=PP_ALIGN.CENTER)

strip = note_strip(s, MX, 6.4, CW, 0.5,
                   "Need: one connected system that links every learning "
                   "activity from course creation to learner results.",
                   fill=ORANGE_SOFT, color=RGBColor(0xC2, 0x41, 0x0C))

A(s, h, "fade", 0)
A(s, [left, lt, lb], "flyL", 350)
A(s, tool_shapes, "fade", 800)
A(s, [arr, arr_t], "flyB", 1350)
A(s, [unified, ut1, ut2], "fade", 1800)
A(s, [strip], "flyB", 2300)
deck.close_group(s)
notes(s, "Let me start with the problem. In a technology company like Xebia, training operations depend on "
         "courses, batches, assessments and events. But these were handled in separate tools — spreadsheets, "
         "forms, chat groups and folders. The result? Duplicate data, no visibility, delayed evaluation. "
         "So the need was clear: one connected system for Admin, Trainer and Student. "
         "(Slide time: ~25 seconds.)")

# ---------------------------------------------------------------- Slide 4 ---
s = deck.new_slide()
h = header(s, "Literature Review",
           "We studied popular LMS platforms used in education and industry")

cols = [MX, MX + 2.5, MX + 7.2]
colw = [2.4, 4.6, 4.9]
head_row = ["System", "What it does well", "Limitation for enterprise training"]
hy = 1.82
hdr_shapes = []
for i in range(3):
    hb = rrect(s, cols[i], hy, colw[i], 0.5, INK, None, radius=0.10)
    fit_text(hb, head_row[i], size=12, color=WHITE, bold=True,
             align=PP_ALIGN.LEFT if i == 0 else PP_ALIGN.LEFT)
    hdr_shapes.append(hb)

rows = [
    ("Moodle", "Free, open-source, very flexible plug-ins",
     "Dated interface; heavy set-up and maintenance"),
    ("Canvas", "Modern cloud LMS, popular in universities",
     "Paid licensing; weak on corporate batch allocation"),
    ("Google Classroom", "Extremely simple to start and use",
     "Basic assessments; limited analytics and reports"),
    ("Blackboard", "Long-standing enterprise suite",
     "Costly and complex for smaller organisations"),
]
row_shapes = []
ry = 2.44
for i, (a_, b_, c_) in enumerate(rows):
    fill = WHITE if i % 2 == 0 else LIGHT
    r1 = rrect(s, cols[0], ry, colw[0], 0.64, fill, CARD, radius=0.10)
    fit_text(r1, a_, size=12.5, color=INK, bold=True, align=PP_ALIGN.LEFT)
    r1.text_frame.margin_left = Inches(0.14)
    r2 = rrect(s, cols[1], ry, colw[1], 0.64, fill, CARD, radius=0.10)
    fit_text(r2, b_, size=11.5, color=SLATE, bold=False, align=PP_ALIGN.LEFT)
    r2.text_frame.margin_left = Inches(0.14)
    r3 = rrect(s, cols[2], ry, colw[2], 0.64, fill, CARD, radius=0.10)
    fit_text(r3, c_, size=11.5, color=RGBColor(0xC2, 0x41, 0x0C),
             bold=False, align=PP_ALIGN.LEFT)
    r3.text_frame.margin_left = Inches(0.14)
    row_shapes.append([r1, r2, r3])
    ry += 0.72

gap = rrect(s, MX, 5.45, CW, 1.28, ORANGE_SOFT, RGBColor(0xFE, 0xD7, 0xB8),
            radius=0.09)
gt = tb(s, MX + 0.3, 5.62, 11.6, 0.35, "Gap we identified", size=13.5,
        color=RGBColor(0xC2, 0x41, 0x0C), bold=True)
gb = tb(s, MX + 0.3, 6.0, 11.6, 0.65,
        "Enterprise training also needs trainer–batch allocation, coding "
        "assessments, strict role-based portals and a modern full-stack build. "
        "Our project follows the standard course → assessment → result model, "
        "but is built specifically for these enterprise needs.",
        size=12, color=SLATE, line_spacing=1.2)

A(s, h, "fade", 0)
A(s, hdr_shapes, "flyB", 350)
for i, rs in enumerate(row_shapes):
    A(s, rs, "flyL", 750 + i * 280)
A(s, [gap, gt, gb], "fade", 2000)
deck.close_group(s)
notes(s, "For literature review, we compared four widely used systems. Moodle is free but needs heavy "
         "plug-in work. Canvas is modern but paid and school-focused. Google Classroom is simple but has "
         "basic assessments. Blackboard is costly. The gap for enterprises: batch and trainer allocation, "
         "coding assessments and strict role portals. Our project targets exactly this gap. "
         "(Slide time: ~30 seconds.)")

# ---------------------------------------------------------------- Slide 5 ---
s = deck.new_slide()
h = header(s, "Project Objectives",
           "Six clear goals set at the start of the internship")

objs = [
    ("01", "Unified Platform", "One LMS where all learning activities happen in a single place.", TEAL),
    ("02", "Role-Based Portals", "Separate, purpose-built spaces for Admin, Trainer and Student.", ORANGE),
    ("03", "Content Management", "Create and organize courses, modules, lessons and categories.", PURPLE),
    ("04", "Assessment Engine", "Build, publish, attempt and evaluate assessments end to end.", TEAL),
    ("05", "Progress & Results", "Track learner progress, show results and award certificates.", ORANGE),
    ("06", "Modern Architecture", "Secure REST services, database design and cloud deployment.", PURPLE),
]
gx = [MX, MX + 4.19, MX + 8.38]
gy = [1.85, 4.02]
cards = []
for i, (n_, t_, b_, col) in enumerate(objs):
    x, y = gx[i % 3], gy[i // 3]
    cards.append(feature_card(s, x, y, 3.85, 1.95, n_, t_, b_, col))

strip = note_strip(s, MX, 6.3, CW, 0.5,
                   "Core vision:  one platform connecting the complete "
                   "learning lifecycle — from course creation to learner outcomes.")

A(s, h, "fade", 0)
for i, c in enumerate(cards):
    A(s, c, "flyB", 350 + i * 270)
A(s, [strip], "fade", 2100)
deck.close_group(s)
notes(s, "Our objectives were six. Give one unified platform; separate portals for each role; manage content; "
         "run the full assessment engine; track progress and results; and do all of this on a modern, secure, "
         "cloud-ready architecture. The core vision: connect the complete learning lifecycle in one platform. "
         "(Slide time: ~25 seconds.)")

# ---------------------------------------------------------------- Slide 6 ---
s = deck.new_slide()
h = header(s, "Project Overview",
           "One platform — three role-specific portals")

portals = [
    (MX, "A", "Administrator", "Runs the platform", [
        "User management & profiles",
        "Courses & curriculum builder",
        "Batch & trainer allocation",
        "Events & registrations",
        "16 analytics dashboards",
    ], TEAL),
    (MX + 4.19, "T", "Trainer", "Delivers & assesses", [
        "View assigned batches",
        "Assessment builder & publishing",
        "Evaluate submissions & grade",
        "Reports & leaderboard",
        "Event viewing",
    ], ORANGE),
    (MX + 8.38, "S", "Student", "Learns & earns", [
        "Browse & enroll in courses",
        "Lessons with progress tracking",
        "Take MCQ / coding assessments",
        "Results & printable certificates",
        "Events, feedback & notifications",
    ], PURPLE),
]
pcards = []
for x, letter, name, tag, items, col in portals:
    pcards.append(portal_card(s, x, 1.82, 3.85, 3.95, letter, name, tag,
                              items, col, None))

strip6 = note_strip(s, MX, 6.1, CW, 0.55,
                    "One login  ·  one data store  ·  one consistent "
                    "experience across all three portals.")

A(s, h, "fade", 0)
for i, c in enumerate(pcards):
    A(s, c, "flyB", 400 + i * 450)
A(s, [strip6], "fade", 1900)
deck.close_group(s)
notes(s, "The project has three portals. The Administrator manages users, courses, batches, events and "
         "analytics. The Trainer creates assessments, evaluates submissions and views reports. The Student "
         "enrolls, learns, tracks progress, attempts assessments and earns certificates. Different "
         "experiences, one common platform. (Slide time: ~25 seconds.)")

# ---------------------------------------------------------------- Slide 7 ---
s = deck.new_slide()
h = header(s, "Development Methodology",
           "An iterative, feature-by-feature approach with weekly reviews")

steps = [
    "Understand\nworkflows",
    "Design UI\n& APIs",
    "Build\nfeatures",
    "Test end\nto-end",
    "Refine &\nrepeat",
]
chevs = []
cx = MX
for i, st in enumerate(steps):
    col = [TEAL, TEAL_DARK, ORANGE, PURPLE, INK][i]
    ch = shape(s, MSO_SHAPE.CHEVRON, cx, 2.1, 2.65, 1.15, col)
    fit_text(ch, st, size=13, color=WHITE, bold=True, line_spacing=1.05)
    chevs.append(ch)
    cx += 2.42

supports = [
    ("Weekly mentor reviews", "Demo after every module, feedback captured, "
     "then incorporated in the next iteration.", TEAL),
    ("Git-based teamwork", "Branch-per-feature, regular commits and pull "
     "requests kept the codebase clean.", ORANGE),
    ("Cross-module validation", "Every feature tested across portals — "
     "what Admin creates must work for Trainer and Student.", PURPLE),
]
scards = []
sx = MX
for t_, b_, col in supports:
    card = rrect(s, sx, 3.75, 3.85, 1.85, WHITE, CARD, radius=0.09)
    bar = rect(s, sx, 3.75, 0.09, 1.85, col)
    tt = tb(s, sx + 0.3, 3.98, 3.35, 0.4, t_, size=13.5, color=INK, bold=True)
    bb = tb(s, sx + 0.3, 4.42, 3.35, 1.0, b_, size=11.5, color=SLATE,
            line_spacing=1.16)
    scards.append([card, bar, tt, bb])
    sx += 4.19

strip = note_strip(s, MX, 5.95, CW, 0.55,
                   "Cycle:  requirements  →  design  →  build  →  validate  "
                   "→  feedback  →  improve   (repeated every week)")

A(s, h, "fade", 0)
A(s, chevs, "flyL", 350)
for i, c in enumerate(scards):
    A(s, c, "flyB", 1100 + i * 350)
A(s, [strip], "fade", 2200)
deck.close_group(s)
notes(s, "We followed an iterative, feature-by-feature method. Understand the workflow, design the UI and "
         "APIs, build the feature, test it end to end, then refine. Weekly mentor reviews kept us aligned, "
         "Git branches kept the code clean, and we validated every feature across all three portals. "
         "(Slide time: ~25 seconds.)")

# ---------------------------------------------------------------- Slide 8 ---
s = deck.new_slide()
h = header(s, "How the System Works",
           "Every click in the browser travels through a secure, verified path")

# Layer A — browser
bandA = rrect(s, 3.17, 1.78, 7.0, 0.74, INK, None, radius=0.12)
badgeA = oval(s, 3.38, 1.93, 0.44, TEAL)
fit_text(badgeA, "1", size=13, color=WHITE, bold=True)
at = tb(s, 4.0, 1.87, 6.0, 0.6,
        "Browser  ·  React 19 App\nAdmin / Trainer / Student portals",
        size=12, color=WHITE, bold=True, line_spacing=1.1)

arr1 = shape(s, MSO_SHAPE.DOWN_ARROW, 6.37, 2.56, 0.6, 0.4, TEAL)
a1t = tb(s, 7.15, 2.6, 4.0, 0.32, "HTTPS  +  JWT token", size=11,
         color=TEAL_DARK, bold=True)

# Layer B — gateway
bandB = rrect(s, 3.17, 3.0, 7.0, 0.74, TEAL, None, radius=0.12)
badgeB = oval(s, 3.38, 3.15, 0.44, WHITE)
fit_text(badgeB, "2", size=13, color=TEAL, bold=True)
bt = tb(s, 4.0, 3.09, 6.0, 0.6,
        "API Gateway  :8080  (Spring Cloud Gateway)\n"
        "Verifies login, role & permissions  —  58 security rules",
        size=12, color=WHITE, bold=True, line_spacing=1.1)

arr2 = shape(s, MSO_SHAPE.DOWN_ARROW, 6.37, 3.78, 0.6, 0.34, MUTED)
a2t = tb(s, 7.15, 3.8, 4.4, 0.3, "routes by path to the right service",
         size=10.5, color=SLATE)

# Layer C — five services
services = [
    ("User", ":8081"), ("Course", ":8084"), ("Batch", ":8085"),
    ("Assessment", ":8086"), ("Event", ":8087"),
]
svc_cards = []
sx = MX
for i, (nm, port) in enumerate(services):
    c = rrect(s, sx, 4.2, 2.25, 0.86, WHITE, TEAL, radius=0.12, line_w=1.5)
    t_ = tb(s, sx, 4.32, 2.25, 0.3, nm, size=12.5, color=INK, bold=True,
            align=PP_ALIGN.CENTER)
    p_ = tb(s, sx, 4.63, 2.25, 0.28, port, size=11, color=TEAL_DARK,
            align=PP_ALIGN.CENTER)
    svc_cards.append([c, t_, p_])
    sx += 2.49
c_label = tb(s, MX, 5.12, CW, 0.3,
             "3  ·  Business logic lives in each microservice",
             size=11, color=SLATE, align=PP_ALIGN.CENTER)

# converge arrows
line1 = rect(s, 2.0, 5.5, 9.3, 0.02, MUTED)
arr3 = shape(s, MSO_SHAPE.DOWN_ARROW, 6.37, 5.5, 0.6, 0.34, MUTED)

# Layer D — database
bandD = rrect(s, 3.17, 5.9, 7.0, 0.66, INK_SOFT, None, radius=0.12)
badgeD = oval(s, 3.38, 6.01, 0.44, ORANGE)
fit_text(badgeD, "4", size=13, color=WHITE, bold=True)
dt = tb(s, 4.0, 6.0, 6.0, 0.5,
        "PostgreSQL 16 database  +  Redis cache   — data saved & read",
        size=12, color=WHITE, bold=True)

note = note_strip(s, MX, 6.68, CW, 0.36,
                  "Security: identity headers sent by clients are removed at "
                  "the gateway — verified ones are added only after the token check.",
                  fill=TEAL_SOFT, color=TEAL_DARK, size=10.5)

A(s, h, "fade", 0)
A(s, [bandA, badgeA, at], "flyB", 350)
A(s, [arr1, a1t], "fade", 800)
A(s, [bandB, badgeB, bt], "flyB", 1100)
A(s, [arr2, a2t], "fade", 1550)
A(s, sum(svc_cards, []), "flyB", 1850)
A(s, [c_label], "fade", 2300)
A(s, [line1, arr3], "fade", 2550)
A(s, [bandD, badgeD, dt], "flyB", 2800)
A(s, [note], "fade", 3200)
deck.close_group(s)
notes(s, "This is the heart of the project — how it works. Step 1: the user acts in the React browser app. "
         "Step 2: the request goes to the API Gateway with a JWT token. The gateway verifies the login, the "
         "role and 58 security rules — clients cannot fake their identity. Step 3: the request is routed to "
         "one of five microservices — User, Course, Batch, Assessment and Event. Step 4: data is stored in "
         "PostgreSQL with Redis as cache. This is a true microservices architecture. "
         "(Slide time: ~35 seconds — most important slide.)")

# ---------------------------------------------------------------- Slide 9 ---
s = deck.new_slide()
h = header(s, "Technologies, Tools & Platforms",
           "A modern, industry-standard full-stack combination")

stack = [
    ("Frontend", TEAL, [
        "React 19", "TanStack Router", "React Query", "Tailwind CSS 4",
        "Recharts", "Monaco Editor", "Zustand", "shadcn/ui components",
    ]),
    ("Backend", ORANGE, [
        "Java 17", "Spring Boot 3.3", "Spring Cloud Gateway", "REST APIs",
        "BCrypt + JWT", "Spring Data JPA", "Global error handling", "Maven build",
    ]),
    ("Data & Storage", PURPLE, [
        "PostgreSQL 16", "Redis 7 cache", "Flyway migrations", "19 SQL migrations",
        "Normalized schema", "Soft deletes", "UUID keys", "Query indexing",
    ]),
    ("DevOps & Cloud", TEAL_DARK, [
        "Docker Compose", "Vercel (frontend)", "Render (services)",
        "GitHub version control", "CI-ready build", "Environment configs",
        "Health checks", "Load tested",
    ]),
]
colcards = []
cx = MX
for name, col, items in stack:
    card = rrect(s, cx, 1.85, 2.87, 4.75, WHITE, CARD, radius=0.08)
    head = rrect(s, cx, 1.85, 2.87, 0.62, col, None, radius=0.08)
    mask = rect(s, cx, 2.25, 2.85, 0.24, col)
    ht = tb(s, cx, 1.99, 2.87, 0.36, name, size=14, color=WHITE, bold=True,
            align=PP_ALIGN.CENTER)
    chips = []
    yy = 2.7
    for it in items:
        c = chip(s, cx + 0.2, yy, 2.47, 0.36, it, fill=LIGHT, color=INK_SOFT,
                 size=10.5, bold=True, line=CARD)
        chips.append(c)
        yy += 0.47
    colcards.append([card, head, mask, ht] + chips)
    cx += 3.12


A(s, h, "fade", 0)
for i, c in enumerate(colcards):
    A(s, c, "flyB", 350 + i * 420)
deck.close_group(s)
notes(s, "Technology stack. Frontend: React 19 with TanStack Router, Tailwind CSS and reusable components. "
         "Backend: Java 17, Spring Boot microservices behind a Spring Cloud Gateway, secured with BCrypt and "
         "JWT. Data: PostgreSQL 16 with Redis cache and Flyway migrations — nineteen of them. Deployment: "
         "Docker locally, Vercel for the frontend and Render for the backend services. "
         "(Slide time: ~25 seconds.)")

# --------------------------------------------------------------- Slide 10 ---
s = deck.new_slide()
h = header(s, "Implementation · Secure Login",
           "How authentication works — from form fill to verified request")

auth_steps = [
    ("1", "Sign-in form", "User enters email, password and selects the "
     "portal tab — Admin, Trainer or Student.", TEAL),
    ("2", "Password check", "User Service compares the password with the "
     "stored BCrypt hash. Plain text is never stored.", ORANGE),
    ("3", "Token issued", "A signed JWT is created, valid for 60 minutes, "
     "carrying the user id and role.", PURPLE),
    ("4", "Gateway verifies", "On every request the gateway checks the "
     "signature, expiry and the 58-rule role matrix.", TEAL),
    ("5", "Service call", "Only after verification, identity headers are "
     "passed to the microservice.", ORANGE),
    ("6", "Instant invalidation", "A password change or admin suspension "
     "kills all old tokens immediately.", PURPLE),
]
gx = [MX, MX + 4.19, MX + 8.38]
gy = [1.85, 4.02]
scards = []
for i, (n_, t_, b_, col) in enumerate(auth_steps):
    x, y = gx[i % 3], gy[i // 3]
    scards.append(step_card(s, x, y, 3.85, 1.95, n_, t_, b_, col))

strip = note_strip(s, MX, 6.3, CW, 0.52,
                   "Security highlight:  student assessment responses never "
                   "receive the answer key — it is stripped on the server "
                   "before the list reaches the student.")

A(s, h, "fade", 0)
for i, c in enumerate(scards):
    A(s, c, "flyB", 350 + i * 270)
A(s, [strip], "fade", 2100)
deck.close_group(s)
notes(s, "Let me explain the security implementation. The user signs in with email, password and portal role. "
         "The User Service checks the BCrypt hash — we never store plain passwords. A signed JWT is issued "
         "for 60 minutes. On every single request, the gateway verifies the token signature, expiry and our "
         "58-rule role matrix, then passes verified identity headers to the services. If a password changes "
         "or an admin suspends an account, all old tokens die instantly. And answer keys are never sent to "
         "student devices. (Slide time: ~35 seconds.)")

# --------------------------------------------------------------- Slide 11 ---
s = deck.new_slide()
h = header(s, "Implementation · Complete Learning Lifecycle",
           "Seven stages — each performed by the right role")

stages = [
    ("1", "Create\nCourse", "Admin", TEAL),
    ("2", "Assign\nBatch", "Admin", TEAL),
    ("3", "Publish\nAssessment", "Trainer", ORANGE),
    ("4", "Student\nAttempts", "Student", PURPLE),
    ("5", "Trainer\nEvaluates", "Trainer", ORANGE),
    ("6", "Result &\nCertificate", "Student", PURPLE),
    ("7", "Analytics\n& Reports", "Admin", TEAL),
]
node_d = 0.78
xs = [0.62 + i * 1.79 for i in range(7)]
lifecycle = []
for i, ((n_, lab, role, col), x) in enumerate(zip(stages, xs)):
    circ = oval(s, x, 2.15, node_d, col)
    fit_text(circ, n_, size=18, color=WHITE, bold=True)
    lb = tb(s, x - 0.42, 3.05, node_d + 0.84, 0.6, lab, size=11.5, color=INK,
            bold=True, align=PP_ALIGN.CENTER, line_spacing=1.05)
    pill = chip(s, x - 0.28, 3.72, node_d + 0.56, 0.3, role,
                fill={TEAL: TEAL_SOFT, ORANGE: ORANGE_SOFT,
                      PURPLE: PURPLE_SOFT}[col],
                color=col, size=9.5, bold=True)
    lifecycle.append([circ, lb, pill])
    if i < 6:
        conn = rect(s, x + node_d + 0.12, 2.15 + node_d / 2 - 0.02,
                    1.79 - node_d - 0.24, 0.045, CARD)
        lifecycle[-1].append(conn)

role_cards = [
    ("Admin starts the journey", "Creates courses, categories and batches, "
     "then allocates trainers to batches.", TEAL),
    ("Trainer delivers & grades", "Builds and publishes assessments, evaluates "
     "submissions, publishes results.", ORANGE),
    ("Student learns & earns", "Enrolls, completes lessons, attempts quizzes, "
     "passes and earns a certificate.", PURPLE),
]
rcards = []
rx = MX
for t_, b_, col in role_cards:
    card = rrect(s, rx, 4.4, 3.85, 1.55, WHITE, CARD, radius=0.09)
    bar = rect(s, rx, 4.4, 3.85, 0.08, col)
    tt = tb(s, rx + 0.26, 4.62, 3.35, 0.36, t_, size=13, color=INK, bold=True)
    bb = tb(s, rx + 0.26, 5.04, 3.35, 0.8, b_, size=11.5, color=SLATE,
            line_spacing=1.16)
    rcards.append([card, bar, tt, bb])
    rx += 4.19

strip = note_strip(s, MX, 6.2, CW, 0.5,
                   "Cross-portal continuity:  what one role does automatically "
                   "becomes meaningful work for the next role.")

A(s, h, "fade", 0)
for i, g in enumerate(lifecycle):
    A(s, g, "flyB", 350 + i * 260)
for i, c in enumerate(rcards):
    A(s, c, "fade", 2200 + i * 300)
A(s, [strip], "fade", 3200)
deck.close_group(s)
notes(s, "This shows the complete working of the platform as one flow. The Admin creates a course and "
         "assigns batches. The Trainer publishes an assessment. The Student attempts it. The Trainer "
         "evaluates, the Student receives the result and certificate, and finally the Admin sees analytics. "
         "Seven stages, three roles, one connected lifecycle — activities of one role automatically become "
         "work for the next. (Slide time: ~35 seconds.)")

# --------------------------------------------------------------- Slide 12 ---
s = deck.new_slide()
h = header(s, "Implementation · Feature Spotlight",
           "Six flagship features that make the platform enterprise-ready")

feats = [
    ("1", "Curriculum Builder", "Drag-and-drop builder for modules, "
     "sub-modules and lessons — video, text, links and documents.", TEAL),
    ("2", "Multi-Mode Assessments", "MCQ, true/false, multi-select, "
     "descriptive and coding question types in one builder.", ORANGE),
    ("3", "Coding Editor", "VS Code-grade Monaco editor inside quizzes — "
     "students write code directly in the assessment.", PURPLE),
    ("4", "Allocation Matrix", "Admin wizard allocates trainers to "
     "batches and courses with workload analytics.", TEAL),
    ("5", "Certificates", "Passed students get a printable certificate "
     "generated right in the browser.", ORANGE),
    ("6", "AI Study Bot", "Groq-powered chat bot helps students; AI also "
     "generates assessment descriptions and questions.", PURPLE),
]
gx = [MX, MX + 4.19, MX + 8.38]
gy = [1.85, 4.32]
fcards = []
for i, (n_, t_, b_, col) in enumerate(feats):
    x, y = gx[i % 3], gy[i // 3]
    fcards.append(feature_card(s, x, y, 3.85, 2.2, n_, t_, b_, col))


A(s, h, "fade", 0)
for i, c in enumerate(fcards):
    A(s, c, "flyB", 350 + i * 270)
deck.close_group(s)
notes(s, "A closer look at six flagship features. The curriculum builder for structured content. A multi-mode "
         "assessment builder covering MCQ to coding questions. The Monaco coding editor — the same editor as "
         "VS Code. The allocation matrix for trainer–batch–course planning. Printable certificates for passed "
         "students. And an AI Study Bot powered by Groq that helps students and even generates questions. "
         "(Slide time: ~30 seconds.)")

# --------------------------------------------------------------- Slide 13 ---
s = deck.new_slide()
h = header(s, "Results & Achievements",
           "What we actually delivered — measured in real numbers")

kpis = [
    ("6", "Microservices\nrunning in Docker", TEAL),
    ("77", "App routes across\n3 portals", ORANGE),
    ("153", "Java classes in\nthe backend", PURPLE),
    ("46+", "Reusable UI\ncomponents", TEAL),
    ("19", "Database migrations\n(Flyway)", ORANGE),
    ("100%", "Live on cloud —\nVercel + Render", PURPLE),
]
gx = [MX, MX + 4.19, MX + 8.38]
gy = [1.82, 3.58]
ktiles = []
for i, (num, lab, col) in enumerate(kpis):
    x, y = gx[i % 3], gy[i // 3]
    ktiles.append(stat_tile(s, x, y, 3.85, 1.55, num, lab, col))

checks = rrect(s, MX, 5.42, CW, 1.45, WHITE, CARD, radius=0.08)
ch_t = tb(s, MX + 0.3, 5.58, 11.6, 0.3, "Quality checkpoints passed",
          size=13, color=INK, bold=True)
c1 = check_row(s, MX + 0.3, 5.98, 5.6, "Load tested with 50 concurrent users", True, size=12)
c2 = check_row(s, MX + 6.4, 5.98, 5.4, "Gateway security: 58 role rules live", True, size=12)
c3 = check_row(s, MX + 0.3, 6.42, 5.6, "16 admin analytics dashboards built", True, size=12)
c4 = check_row(s, MX + 6.4, 6.42, 5.4, "Latest feature: students see only published batch courses", True, size=11.5)

A(s, h, "fade", 0)
for i, t_ in enumerate(ktiles):
    A(s, t_, "flyB", 350 + i * 250)
A(s, [checks, ch_t, c1, c2, c3, c4], "fade", 2100)
deck.close_group(s)
notes(s, "Now the results — with real numbers from the repository. Six microservices running in Docker. "
         "77 application routes across the three portals. 153 Java classes in the backend. More than 46 "
         "reusable UI components. 19 database migrations. And the whole system is live on the cloud — "
         "Vercel and Render. Quality checkpoints: load tested with 50 concurrent users, 58 gateway security "
         "rules live, 16 analytics dashboards, and our latest feature — students only see published "
         "courses of their own batch. (Slide time: ~30 seconds.)")

# --------------------------------------------------------------- Slide 14 ---
s = deck.new_slide()
h = header(s, "Value — Traditional Way vs Our LMS",
           "Why an integrated platform beats scattered tools")

# left panel
lp = rrect(s, MX, 1.85, 5.7, 4.3, LIGHT, CARD, radius=0.08)
lh = rrect(s, MX, 1.85, 5.7, 0.62, MUTED, None, radius=0.08)
lm = rect(s, MX, 2.2, 5.7, 0.28, MUTED)
lt = tb(s, MX, 1.99, 5.7, 0.36, "Traditional Approach", size=15, color=WHITE,
        bold=True, align=PP_ALIGN.CENTER)
lrows = []
ly = 2.72
for t_ in ["Separate tools for each activity",
           "Repeated data entry everywhere",
           "Limited cross-functional visibility",
           "Disconnected learner journey",
           "Manual coordination & delays"]:
    m = oval(s, MX + 0.35, ly, 0.3, RGBColor(0xFE, 0xC7, 0xC7))
    fit_text(m, "✗", size=11, color=RED, bold=True)
    t2 = tb(s, MX + 0.8, ly + 0.02, 4.6, 0.3, t_, size=12.5, color=SLATE)
    lrows += [m, t2]
    ly += 0.62

# right panel
rp = rrect(s, 7.08, 1.85, 5.7, 4.3, TEAL_SOFT, RGBColor(0xB8, 0xE8, 0xE3),
           radius=0.08)
rh = rrect(s, 7.08, 1.85, 5.7, 0.62, TEAL, None, radius=0.08)
rm = rect(s, 7.08, 2.2, 5.7, 0.28, TEAL)
rt = tb(s, 7.08, 1.99, 5.7, 0.36, "Xebia LMS", size=15, color=WHITE,
        bold=True, align=PP_ALIGN.CENTER)
rrows = []
ry = 2.72
for t_ in ["Single integrated platform",
           "Role-specific workflows",
           "Connected data and services",
           "End-to-end learning journey",
           "Centralized analytics & reports"]:
    m = oval(s, 7.43, ry, 0.3, TEAL)
    fit_text(m, "✓", size=11, color=WHITE, bold=True)
    t2 = tb(s, 7.88, ry + 0.02, 4.6, 0.3, t_, size=12.5, color=INK_SOFT)
    rrows += [m, t2]
    ry += 0.62

vs = oval(s, 6.17, 3.55, 1.0, ORANGE)
fit_text(vs, "VS", size=20, color=WHITE, bold=True)

strip = note_strip(s, MX, 6.4, CW, 0.52,
                   "Key value:  content, operations, assessment and "
                   "monitoring are connected — not isolated functions.",
                   fill=ORANGE_SOFT, color=RGBColor(0xC2, 0x41, 0x0C))

A(s, h, "fade", 0)
A(s, [lp, lh, lm, lt] + lrows, "flyL", 350)
A(s, [rp, rh, rm, rt] + rrows, "flyR", 900)
A(s, [vs], "fade", 1500)
A(s, [strip], "flyB", 1950)
deck.close_group(s)
notes(s, "A quick comparison. The traditional way uses separate tools, repeats data entry, and leaves managers "
         "with limited visibility. Our LMS gives one integrated platform, role-specific workflows, connected "
         "data and centralised analytics. The key value: content, operations, assessment and monitoring are "
         "connected instead of isolated. (Slide time: ~25 seconds.)")

# --------------------------------------------------------------- Slide 15 ---
s = deck.new_slide()
bg15 = pic_cover(s, DEMO_BG)
# soft white veil so content stays readable
veil15 = rect(s, 0, 0, SW, SH, WHITE)
try:
    from pptx.oxml.ns import qn as _qn
    solid = veil15.fill._xPr.find(_qn("a:solidFill"))
    srgb = solid.find(_qn("a:srgbClr"))
    srgb.append(parse_xml(f'<a:alpha xmlns:a="{A_NS}" val="72000"/>'))
except Exception:
    pass
h = header(s, "Live Demo — 2 Minutes",
           "The project is running on my laptop right now")

demo_left = rrect(s, MX, 1.85, 7.35, 4.9, WHITE, CARD, radius=0.08)
dl_t = tb(s, MX + 0.32, 2.08, 6.7, 0.35, "What I will show you", size=15,
          color=INK, bold=True)
demo_steps = [
    ("1", "Secure login", "Sign in with one click — JWT token issued instantly."),
    ("2", "Student journey", "Enroll in a course → open a lesson → mark complete → progress updates."),
    ("3", "Trainer journey", "Build an assessment → publish it → evaluate a submitted quiz."),
    ("4", "Admin journey", "Create a user → open the batch allocation matrix → view analytics."),
    ("5", "Result", "Open a passed result and print the certificate."),
]
dy = 2.55
dshapes = []
for n_, t_, b_ in demo_steps:
    c = oval(s, MX + 0.32, dy, 0.44, TEAL)
    fit_text(c, n_, size=13, color=WHITE, bold=True)
    t1 = tb(s, MX + 0.92, dy - 0.02, 6.1, 0.3, t_, size=13, color=INK, bold=True)
    t2 = tb(s, MX + 0.92, dy + 0.28, 6.1, 0.4, b_, size=11.5, color=SLATE)
    dshapes.append([c, t1, t2])
    dy += 0.82

# right column
big = oval(s, 8.9, 2.0, 2.5, INK)
big_ring = oval(s, 8.75, 1.85, 2.8, None, TEAL, dh=2.8)
big_ring.fill.background()
fit_text(big, "LIVE\nDEMO", size=26, color=TEAL_BRIGHT, bold=True,
         line_spacing=1.0)

env = rrect(s, 8.35, 5.0, 4.43, 1.75, INK, None, radius=0.10)
et = tb(s, 8.6, 5.18, 4.0, 0.3, "Running on my laptop", size=13,
        color=TEAL_BRIGHT, bold=True)
eb2 = bullets(s, 8.6, 5.55, 4.0, 1.1, [
    "Docker: 6 backend services",
    "React frontend on localhost:3000",
    "PostgreSQL + Redis databases",
], size=11.5, color=RGBColor(0xCB, 0xD5, 0xE1), gap=5)

A(s, h, "fade", 0)
A(s, [demo_left, dl_t], "fade", 300)
for i, g in enumerate(dshapes):
    A(s, g, "flyL", 700 + i * 300)
A(s, [big, big_ring], "fade", 2200)
A(s, [env, et, eb2], "flyB", 2600)
deck.close_group(s)
notes(s, "Now the most important part — the live demo. The project is running on my laptop: six Docker "
         "backend services, the React frontend on localhost 3000, PostgreSQL and Redis. I will show you: "
         "secure login, the student journey — enroll, lesson, progress; the trainer journey — build, publish, "
         "evaluate; the admin journey — user creation, allocation matrix, analytics; and finally a result "
         "with a printable certificate. (Demo time: ~2 minutes. Press the demo now.)")

# --------------------------------------------------------------- Slide 16 ---
s = deck.new_slide()
h = header(s, "Conclusion & Future Scope",
           "What we achieved — and what comes next")

# conclusion
cc = rrect(s, MX, 1.85, 5.95, 4.35, WHITE, CARD, radius=0.08)
chd = rrect(s, MX, 1.85, 5.95, 0.6, TEAL, None, radius=0.08)
chm = rect(s, MX, 2.2, 5.95, 0.26, TEAL)
cht = tb(s, MX, 1.98, 5.95, 0.36, "Conclusion", size=15, color=WHITE,
         bold=True, align=PP_ALIGN.CENTER)
crows = []
cy = 2.75
for t_ in [
    "Delivered a working, role-based enterprise LMS",
    "Secure microservices architecture with gateway auth",
    "Real end-to-end flow: course → batch → assessment → result",
    "Deployed live on Vercel + Render, load tested",
]:
    m = oval(s, MX + 0.3, cy, 0.32, TEAL)
    fit_text(m, "✓", size=12, color=WHITE, bold=True)
    t2 = tb(s, MX + 0.76, cy - 0.02, 5.0, 0.55, t_, size=12.5,
            color=INK_SOFT, line_spacing=1.1)
    crows += [m, t2]
    cy += 0.82

# future
fc = rrect(s, 6.83, 1.85, 5.95, 4.35, WHITE, CARD, radius=0.08)
fhd = rrect(s, 6.83, 1.85, 5.95, 0.6, ORANGE, None, radius=0.08)
fhm = rect(s, 6.83, 2.2, 5.95, 0.26, ORANGE)
fht = tb(s, 6.83, 1.98, 5.95, 0.36, "Future Scope", size=15, color=WHITE,
         bold=True, align=PP_ALIGN.CENTER)
frows = []
fy = 2.75
for t_ in [
    "Real-time notifications using WebSockets",
    "AI study bot grounded in actual course content (RAG)",
    "Automated test suite — unit + end-to-end",
    "Mobile responsiveness & course video streaming",
]:
    m = oval(s, 7.13, fy, 0.32, ORANGE)
    fit_text(m, "→", size=12, color=WHITE, bold=True)
    t2 = tb(s, 7.59, fy - 0.02, 5.0, 0.55, t_, size=12.5,
            color=INK_SOFT, line_spacing=1.1)
    frows += [m, t2]
    fy += 0.82

strip = note_strip(s, MX, 6.4, CW, 0.52,
                   "Vision:  one trusted platform for every learning "
                   "activity at Xebia — from course creation to learner outcomes.")

A(s, h, "fade", 0)
A(s, [cc, chd, chm, cht] + crows, "flyL", 350)
A(s, [fc, fhd, fhm, fht] + frows, "flyR", 1000)
A(s, [strip], "fade", 1700)
deck.close_group(s)
notes(s, "To conclude: we delivered a working, role-based enterprise LMS with a secure microservices "
         "architecture, real end-to-end flows, and a live cloud deployment that passed load testing. For the "
         "future: real-time notifications with WebSockets, an AI study bot grounded in actual course content, "
         "an automated test suite, and mobile responsiveness with video streaming. Our vision — one trusted "
         "platform for every learning activity at Xebia. (Slide time: ~30 seconds.)")

# --------------------------------------------------------------- Slide 17 ---
s = deck.new_slide()
bg = pic_cover(s, TITLE_BG)
veil = rect(s, 0, 0, SW, SH, INK)
try:
    from pptx.oxml.ns import qn as _qn
    solid = veil.fill._xPr.find(_qn("a:solidFill"))
    srgb = solid.find(_qn("a:srgbClr"))
    srgb.append(parse_xml(f'<a:alpha xmlns:a="{A_NS}" val="62000"/>'))
except Exception:
    pass

ty = tb(s, 1.5, 2.0, 10.33, 1.3, "Thank You", size=60, color=WHITE, bold=True,
        align=PP_ALIGN.CENTER)
tacc = rect(s, 6.17, 3.4, 1.0, 0.06, TEAL)
qs = tb(s, 1.5, 3.65, 10.33, 0.5, "Questions & feedback are welcome",
        size=17, color=TEAL_BRIGHT, align=PP_ALIGN.CENTER)

nm = tb(s, 1.5, 4.45, 10.33, 0.7,
        "Mritunjai Singh  ·  23CS002773\nProduct Intern & Team Lead  ·  Xebia  ·  Summer Internship 2026",
        size=14, color=RGBColor(0xCB, 0xD5, 0xE1), align=PP_ALIGN.CENTER,
        line_spacing=1.35)

badges = []
bx = 1.35
for t_ in ["Product Thinking", "Frontend Engineering",
           "Team Leadership", "Full-Stack Collaboration"]:
    c = chip(s, bx, 5.75, 2.6, 0.5, t_, fill=RGBColor(0x11, 0x1C, 0x33),
             color=TEAL_BRIGHT, size=11.5, bold=True,
             line=RGBColor(0x1E, 0x3A, 0x4A))
    badges.append(c)
    bx += 2.75

A(s, [ty], "flyB", 200)
A(s, [tacc, qs], "fade", 900)
A(s, [nm], "fade", 1400)
A(s, badges, "flyB", 1850)
deck.close_group(s)
notes(s, "Thank you everyone. This internship gave me product thinking, frontend engineering, team "
         "leadership and full-stack collaboration experience. I am happy to take any questions now. "
         "(Slide time: ~10 seconds + Q&A.)")

# ----------------------------------------------------------------------------
# Save + verify
# ----------------------------------------------------------------------------
deck.prs.core_properties.title = "Xebia Learning Management System — Internship Presentation"
deck.prs.core_properties.author = "Mritunjai Singh (23CS002773)"
deck.prs.core_properties.subject = "Summer Internship Report 2026"
deck.prs.core_properties.comments = "17-slide animated deck for a 6-minute presentation."

deck.save(OUT)
print(f"Saved: {OUT}  ({os.path.getsize(OUT)/1024:.0f} KB)")

# ---- verification pass ----
from pptx import Presentation as _P
p = _P(OUT)
print(f"Slides: {len(p.slides)}")
SW_EMU, SH_EMU = Inches(SW), Inches(SH)
issues = 0
for i, sl in enumerate(p.slides, 1):
    xml = sl._element.xml
    has_timing = "<p:timing" in xml
    has_trans = "<p:transition" in xml
    n_fx = xml.count('presetClass="entr"')
    if not has_trans:
        print(f"  slide {i}: MISSING transition"); issues += 1
    if i not in (1,) and not has_timing:
        print(f"  slide {i}: MISSING timing"); issues += 1
    for sh in sl.shapes:
        if sh.shape_type == 13:  # picture — full-bleed allowed
            continue
        try:
            l, t, w, h = sh.left, sh.top, sh.width, sh.height
        except Exception:
            continue
        if l is None:
            continue
        if l < -Emu(9144) or t < -Emu(9144) or \
           (l + (w or 0)) > SW_EMU + Emu(9144) or \
           (t + (h or 0)) > SH_EMU + Emu(9144):
            print(f"  slide {i}: out-of-bounds shape id={sh.shape_id} "
                  f"L={l/914400:.2f} T={t/914400:.2f} "
                  f"R={(l+(w or 0))/914400:.2f} B={(t+(h or 0))/914400:.2f}")
            issues += 1
    print(f"  slide {i:2d}: {len(sl.shapes):3d} shapes, {n_fx:2d} effects, "
          f"timing={'Y' if has_timing else 'n'}, trans={'Y' if has_trans else 'n'}")
print("Verification issues:", issues)
