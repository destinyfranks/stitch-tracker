"""Generate sample knitting-pattern PDFs used by the parser tests."""
import os
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak

HERE = os.path.dirname(os.path.abspath(__file__))
body = ParagraphStyle('b', fontName='Helvetica', fontSize=10, leading=13, spaceAfter=6)
h1 = ParagraphStyle('h1', fontName='Helvetica-Bold', fontSize=15, leading=19, spaceBefore=10, spaceAfter=6)
h2 = ParagraphStyle('h2', fontName='Helvetica-Bold', fontSize=11, leading=14, spaceBefore=6, spaceAfter=4)
title = ParagraphStyle('t', fontName='Helvetica-Bold', fontSize=26, leading=30, spaceAfter=4)

def footer(c, d):
    c.setFont('Helvetica', 8)
    c.drawString(72, 30, 'Copyright 2026 Willow Lane Knits. For personal use only.')
    c.drawRightString(540, 30, f'Page {d.page}')

def build(name, story):
    SimpleDocTemplate(os.path.join(HERE, "fixtures", name), pagesize=letter).build(story, onFirstPage=footer, onLaterPages=footer)

P = lambda t, s=body: Paragraph(t, s)

sweater = [
    P('Meadow Raglan Pullover', title), P('by Willow Lane Knits'),
    P('Sizes', h1), P('XS (S, M, L, XL, 2XL)'),
    P('Finished bust: 32 (36, 40, 44, 48, 52)" / 81 (91.5, 101.5, 112, 122, 132) cm'),
    P('Length: 22 (22.5, 23, 24, 24.5, 25)"'),
    P('Materials', h1),
    P('Yarn: Worsted weight, 5 (6, 6, 7, 8, 9) skeins of 200 yds each'),
    P('Needles: US 7 (4.5 mm) 24" circular and DPNs; US 6 (4 mm) for ribbing'),
    P('Notions: 4 stitch markers, waste yarn, tapestry needle'),
    P('Gauge', h1), P('18 sts and 24 rnds = 4" in stockinette on larger needles, after blocking.'),
    P('Abbreviations', h1), P('k – knit; p – purl; pm – place marker; sm – slip marker; M1L – make 1 left; M1R – make 1 right; k2tog – knit 2 together; ssk – slip slip knit'),
    P('Yoke', h1),
    P('With smaller needle, cast on 84 (88, 92, 96, 100, 104) sts. Join to work in the round, being careful not to twist, and pm for beginning of round.'),
    P('Rnds 1-8: *K1, p1; rep from * to end.'),
    P('Change to larger needle.'),
    P('Setup rnd: K14 (14, 15, 16, 16, 17), pm, k28 (30, 31, 32, 34, 35), pm, k14 (14, 15, 16, 16, 17), pm, k28 (30, 31, 32, 34, 35).'),
    P('Raglan increases', h2),
    P('Rnd 1 (inc): *K1, M1L, knit to 1 st before marker, M1R, k1, sm; rep from * 3 more times. 8 sts increased.'),
    P('Rnd 2: Knit.'),
    P('Rep Rnds 1-2 20 (23, 25, 27, 29, 31) more times.'),
    P('For sizes XL and 2XL only: work Rnd 1 once more.'),
    P('Divide for body and sleeves', h2),
    P('Next rnd: *Knit to marker, remove marker, place 56 (64, 69, 74, 80, 85) sleeve sts on waste yarn, cast on 6 (6, 8, 8, 10, 10) sts; rep from * once more.'),
    PageBreak(),
    P('Body', h1),
    P('Work even in stockinette until body measures 12 (12, 12.5, 13, 13, 13.5)" from underarm.'),
    P('Change to smaller needle and work in k1, p1 rib for 2". Bind off loosely in pattern.'),
    P('Sleeves (make 2)', h1),
    P('Return 56 (64, 69, 74, 80, 85) held sleeve sts to DPNs. Pick up and knit 6 (6, 8, 8, 10, 10) sts from underarm cast on, pm at center.'),
    P('Dec rnd: K1, k2tog, knit to last 3 sts, ssk, k1. 2 sts decreased.'),
    P('Knit 7 (6, 6, 5, 5, 4) rnds.'),
    P('Rep the last 8 (7, 7, 6, 6, 5) rnds 9 (11, 12, 13, 15, 16) more times.'),
    P('Work even until sleeve measures 16 (16.5, 17, 17, 17.5, 18)" from underarm. Work k1, p1 rib for 2". Bind off.'),
    P('Finishing', h1),
    P('Weave in all ends. Wet block to measurements.'),
]
build('meadow-raglan.pdf', sweater)

hat = [
    P('RIVERSTONE BEANIE', title), P('Designed by A. Example'),
    P('SIZES', ParagraphStyle('c', parent=h2, fontSize=12)), P('To fit head: 18 [20, 22, 24] in'),
    P('MATERIALS', ParagraphStyle('c', parent=h2, fontSize=12)),
    P('1 [1, 2, 2] skeins DK weight yarn; US 5 16" circular; stitch marker.'),
    P('GAUGE', ParagraphStyle('c', parent=h2, fontSize=12)), P('22 sts = 4"'),
    P('BRIM', ParagraphStyle('c', parent=h2, fontSize=12)),
    P('Cast on 96 [108, 120, 132] sts. Pm and join in the rnd.'),
    P('Round 1: *K2, p2; rep from * to end.'),
    P('Repeat Round 1 until brim measures 2 [2, 2.5, 2.5]".'),
    P('CROWN', ParagraphStyle('c', parent=h2, fontSize=12)),
    P('Knit every round until hat measures 6 [6.5, 7, 7.5]" from cast on.'),
    P('Rnd 1: *K10, k2tog; rep from * to end. 88 [99, 110, 121] sts.'),
    P('Rnd 2 and all even rnds: Knit.'),
    P('Rnd 3: *K9, k2tog; rep from * to end.'),
    P('Cut yarn, draw through remaining sts and pull tight. Weave in ends.'),
]
build('riverstone-beanie.pdf', hat)
print('ok')
