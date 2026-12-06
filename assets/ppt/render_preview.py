#!/usr/bin/env python3
"""Approximate PPTX -> PNG renderer for layout QA (Pillow)."""
import os
import sys
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn

SRC = sys.argv[1] if len(sys.argv) > 1 else "assets/ppt/Xebia_LMS_Presentation_Mritunjai.pptx"
OUTDIR = sys.argv[2] if len(sys.argv) > 2 else "assets/ppt/preview"
os.makedirs(OUTDIR, exist_ok=True)

DPI = 120
EMU_IN = 914400
SW, SH = 13.333, 7.5
W, H = int(SW * DPI), int(SH * DPI)

FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
_cache = {}


def font(size_pt, bold=False):
    key = (round(size_pt, 1), bold)
    if key not in _cache:
        px = max(6, int(size_pt * DPI / 72))
        _cache[key] = ImageFont.truetype(FB if bold else FR, px)
    return _cache[key]


def px(emu):
    return emu / EMU_IN * DPI


def rgb_of(color_fmt, default=None):
    try:
        if color_fmt and color_fmt.type is not None and color_fmt.rgb:
            return tuple(color_fmt.rgb)
    except Exception:
        pass
    return default


def shape_fill(sp):
    try:
        el = sp._element
        sf = el.find(qn("p:spPr")).find(qn("a:solidFill"))
        if sf is None:
            return None, 1.0
        srgb = sf.find(qn("a:srgbClr"))
        if srgb is None:
            return None, 1.0
        c = srgb.get("val")
        alpha_el = srgb.find(qn("a:alpha"))
        alpha = int(alpha_el.get("val")) / 100000 if alpha_el is not None else 1.0
        return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4)), alpha
    except Exception:
        return None, 1.0


def shape_line(sp):
    try:
        el = sp._element
        ln = el.find(qn("p:spPr")).find(qn("a:ln"))
        if ln is None:
            return None, 1
        srgb = ln.find(qn("a:solidFill")).find(qn("a:srgbClr"))
        c = srgb.get("val")
        w = int(ln.get("w") or 12700)
        return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4)), max(1, int(w / 12700 * DPI / 72))
    except Exception:
        return None, 1


def blend(base, box, color, alpha):
    if alpha >= 0.999:
        return color
    x0, y0, x1, y1 = box
    region = base.crop(box)
    solid = Image.new("RGB", region.size, color)
    return Image.blend(region, solid, alpha)


def draw_rounded(d, box, radius, fill, outline, width):
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def wrap(text, fnt, max_w, draw):
    words = text.split()
    if not words:
        return [""]
    lines, cur = [], words[0]
    for w in words[1:]:
        t = cur + " " + w
        if draw.textlength(t, font=fnt) <= max_w:
            cur = t
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return lines


def render_text(base, sp, x, y, w, h):
    if not sp.has_text_frame:
        return
    tf = sp.text_frame
    txt = tf.text
    if not txt.strip():
        return
    d = ImageDraw.Draw(base)
    ml = px(tf.margin_left or 0)
    mr = px(tf.margin_right or 0)
    mt = px(tf.margin_top or 0)
    mb = px(tf.margin_bottom or 0)
    inner_w = w - ml - mr

    blocks = []  # (lines, font, color, align, line_h, space_before, space_after)
    for p in tf.paragraphs:
        runs = p.runs
        if not runs:
            continue
        r = runs[0]
        size = r.font.size.pt if r.font.size else 12
        bold = bool(r.font.bold)
        fnt = font(size, bold)
        color = rgb_of(r.font.color, (30, 30, 30))
        align = p.alignment or PP_ALIGN.LEFT
        ls = p.line_spacing if isinstance(p.line_spacing, float) else 1.0
        sa = p.space_after.pt if p.space_after else 0
        sb = p.space_before.pt if p.space_before else 0
        text = "".join(run.text for run in runs)
        lines = []
        for hard in text.split("\n"):
            lines.extend(wrap(hard, fnt, inner_w, d))
        line_h = size * DPI / 72 * 1.22 * ls
        blocks.append((lines, fnt, color, align, line_h, sb * DPI / 72, sa * DPI / 72))

    total = sum(len(b[0]) * b[4] + b[5] + b[6] for b in blocks)
    anchor = tf.vertical_anchor
    if anchor == MSO_ANCHOR.MIDDLE:
        cy = y + mt + (h - mt - mb - total) / 2
    elif anchor == MSO_ANCHOR.BOTTOM:
        cy = y + h - mb - total
    else:
        cy = y + mt

    for lines, fnt, color, align, line_h, sb, sa in blocks:
        cy += sb
        for line in lines:
            tw = d.textlength(line, font=fnt)
            if align == PP_ALIGN.CENTER:
                tx = x + ml + (inner_w - tw) / 2
            elif align == PP_ALIGN.RIGHT:
                tx = x + ml + inner_w - tw
            else:
                tx = x + ml
            d.text((tx, cy + line_h * 0.12), line, font=fnt, fill=color)
            cy += line_h
        cy += sa


def main():
    prs = Presentation(SRC)
    for idx, slide in enumerate(prs.slides, 1):
        base = Image.new("RGB", (W, H), (255, 255, 255))
        for sp in slide.shapes:
            x, y = px(sp.left), px(sp.top)
            w, h = px(sp.width), px(sp.height)
            box = (int(x), int(y), int(x + w), int(y + h))
            if sp.shape_type == MSO_SHAPE_TYPE.PICTURE:
                try:
                    img = Image.open(sp.image.blob and __import__("io").BytesIO(sp.image.blob))
                    img = img.convert("RGB").resize((max(1, int(w)), max(1, int(h))))
                    base.paste(img, (int(x), int(y)))
                except Exception as e:
                    print(f"slide {idx}: picture fail {e}")
                continue
            # autoshape / textbox background
            fill, alpha = shape_fill(sp)
            outline, lw = shape_line(sp)
            if fill is not None:
                kind = getattr(sp, "auto_shape_type", None)
                tmp = Image.new("RGB", (max(1, int(w)), max(1, int(h))), fill)
                if alpha < 0.999:
                    region = base.crop(box).resize(tmp.size)
                    tmp = Image.blend(region, tmp, alpha)
                mask = Image.new("L", tmp.size, 0)
                md = ImageDraw.Draw(mask)
                name = str(kind)
                if "OVAL" in name:
                    md.ellipse([0, 0, tmp.size[0] - 1, tmp.size[1] - 1], fill=255)
                elif "ROUNDED" in name:
                    adj = 0.08
                    try:
                        adj = float(sp.adjustments[0])
                    except Exception:
                        pass
                    rad = int(adj * min(tmp.size))
                    md.rounded_rectangle([0, 0, tmp.size[0] - 1, tmp.size[1] - 1],
                                         radius=rad, fill=255)
                elif "CHEVRON" in name:
                    cut = int(tmp.size[1] * 0.5)
                    md.polygon([(0, 0), (tmp.size[0] - cut, 0),
                                (tmp.size[0] - 1, tmp.size[1] // 2),
                                (tmp.size[0] - cut, tmp.size[1] - 1),
                                (0, tmp.size[1] - 1), (cut, tmp.size[1] // 2)],
                               fill=255)
                elif "DOWN_ARROW" in name:
                    ww, hh = tmp.size
                    sw = int(ww * 0.45)
                    head = int(hh * 0.55)
                    md.polygon([(ww // 2 - sw // 2, 0), (ww // 2 + sw // 2, 0),
                                (ww // 2 + sw // 2, hh - head), (ww - 1, hh - head),
                                (ww // 2, hh - 1), (0, hh - head),
                                (ww // 2 - sw // 2, hh - head)], fill=255)
                else:
                    md.rectangle([0, 0, tmp.size[0] - 1, tmp.size[1] - 1], fill=255)
                base.paste(tmp, (int(x), int(y)), mask)
                if outline:
                    d0 = ImageDraw.Draw(base)
                    if "OVAL" in name:
                        d0.ellipse(box, outline=outline, width=lw)
                    elif "ROUNDED" in name:
                        adj = 0.08
                        try:
                            adj = float(sp.adjustments[0])
                        except Exception:
                            pass
                        d0.rounded_rectangle(
                            box, radius=int(adj * min(w, h)),
                            outline=outline, width=lw)
            elif outline and sp.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE:
                d0 = ImageDraw.Draw(base)
                d0.rectangle(box, outline=outline, width=lw)
            # thin lines (rectangles with tiny height used as dividers)
            if fill is not None and h < 4 and w > 10:
                d0 = ImageDraw.Draw(base)
                d0.rectangle(box, fill=fill)
            render_text(base, sp, x, y, w, h)
        out = os.path.join(OUTDIR, f"slide_{idx:02d}.png")
        base.save(out)
        print(out)


if __name__ == "__main__":
    main()
