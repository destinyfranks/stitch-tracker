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

# --- Modern layout: intro prose, measurement table with wrapped cells, alternating sizes ---
from reportlab.platypus import Table, TableStyle
from reportlab.lib import colors
cell = ParagraphStyle('cell', fontName='Helvetica', fontSize=9, leading=11, alignment=1)
lab = ParagraphStyle('lab', fontName='Helvetica', fontSize=9, leading=11)
def C(t): return Paragraph(t, cell)
rows = [
    ['', C('<b>XS</b>'), C('<b>S</b>'), C('<b>M</b>'), C('<b>L</b>'), C('<b>XL</b>')],
    [Paragraph('Chest circ.', lab), C('88 cm<br/>34¾ in'), C('96 cm<br/>37¾ in'), C('104 cm<br/>41 in'), C('112 cm<br/>44 in'), C('120 cm<br/>47¼ in')],
    [Paragraph('Length', lab), C('52 cm'), C('54 cm'), C('56 cm'), C('58 cm'), C('60 cm')],
    [Paragraph('Sleeve circ.', lab), C('48 - 36 cm<br/>19 - 14 in'), C('48 - 36 cm<br/>19 - 14 in'), C('48 - 36 cm<br/>19 - 14 in'), C('50 - 38 cm<br/>20 - 15 in'), C('50 - 38 cm<br/>20 - 15 in')],
]
t = Table(rows, colWidths=[90, 70, 70, 70, 70, 70])
t.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('LINEBELOW', (0, 0), (-1, -1), 0.5, colors.grey)]))
modern = [
    P('Fjord Sweater', title), P('by Example Studio'),
    P('DESIGN', h1),
    P('Fjord is a relaxed sweater with a deep yoke and a soft, airy fabric. It is a sweater for cold mornings by the water, worn over a shirt or on its own.'),
    P('The sweater is worked top-down in one piece. The neckband is folded and sewn down, and the sleeves are picked up and worked in the round to the cuff.'),
    P('CONSTRUCTION', h1),
    P('The yoke is shaped with raglan increases, and short rows at the back neck raise the back. The body and sleeves are worked in stockinette.'),
    P('SIZE', h1), P('XS (S) M (L) XL'),
    P('FINISHED MEASUREMENTS', h1), t,
    P('MATERIALS', h1),
    P('Yarn: 5 (5) 6 (6) 7 skeins of fingering weight mohair blend'),
    P('Needles: 4 mm (US 6) circular needles, 40 and 80 cm; 3.5 mm (US 4) for ribbing'),
    P('Notions: Stitch markers, scrap yarn, tapestry needle'),
    P('GAUGE', h1), P('22 sts x 30 rows = 10 x 10 cm in stockinette on 4 mm needles'),
    PageBreak(),
    P('NECKBAND', h1),
    P('Using 3.5 mm needle, cast on 96 (100) 104 (108) 112 sts. Join to work in the round and pm at BOR.'),
    P('Rnd 1: *K1 tbl, p1; rep from * to end.'),
    P('Repeat Rnd 1 until neckband measures 6 cm.'),
    P('YOKE', h1),
    P('Change to 4 mm needle. Knit 1 rnd, increasing 8 (12) 12 (16) 20 sts evenly.'),
    P('Inc rnd: *K to 1 st before marker, M1R, k1, sm, k1, M1L; rep from * 3 more times.'),
    P('Rep inc rnd every other rnd 18 (20) 22 (24) 26 more times.'),
    P('BODY', h1),
    P('Work in stockinette until body measures 30 (31) 32 (33) 34 cm from underarm. Work rib for 5 cm and bind off.'),
]
build('fjord-sweater.pdf', modern)

# --- DROPS-style dash-separated sizes ---
drops = [
    P('Harbour Cardigan', title),
    P('SIZE: S - M - L - XL - XXL'),
    P('YARN: 300-350-400-450-500 g of aran yarn'),
    P('NEEDLES: circular needle 5 mm'),
    P('BODY', h1),
    P('Cast on 152-168-184-204-228 stitches with circular needle 5 mm.'),
    P('Work rib for 4 cm. Continue in stockinette until piece measures 38-39-40-41-42 cm.'),
    P('Rows 1-4: knit.'),
]
build('harbour-cardigan.pdf', drops)
print('ok2')

# --- Designer layout: same-size headings in another font, nine sizes over two tables,
#     comma-separated yarn amounts, intro prose with no instructions until "Body".
hd = ParagraphStyle('hd', fontName='Times-Roman', fontSize=10, leading=13, spaceBefore=8, spaceAfter=4)
c9 = ParagraphStyle('c9', fontName='Helvetica', fontSize=9, leading=11)
def T(rows, widths):
    t = Table([[Paragraph(c, c9) for c in r] for r in rows], colWidths=widths)
    t.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'MIDDLE')]))
    return t
amounts = ', '.join(f'{700 + 50*i}g ({round((700 + 50*i) / 28.35, 1)} oz) / {700 + 50*i}m ({round((700 + 50*i) * 1.094)} yds)' for i in range(9))
lash = ', '.join('100g (3.5 oz) / 420m (459 yds)' for _ in range(9))
fluffy = [
    P('Cloud Cardigan', title),
    P('The Cloud Cardigan is a soft, fluffy cardigan for cold days. It works in any colour, and stripes look great too.'),
    P('Share your version with the hashtag #cloudcardigan. Enjoy knitting!'),
    P('Description', hd),
    P('The fluffy parts can be knitted or crocheted; instructions for both are included.'),
    P('The body is worked back and forth from the bottom up to the armholes, then split into a back and two fronts.'),
    P('Important: this cardigan has an oversized fit. Between sizes mostly the width changes.'),
    P('Gauge', hd),
    P('10cm x 10cm = 12 stitches x 16 rows in stockinette on 8mm needles.'),
    P('Measurements of the finished cardigan (in cm / inch):'),
    T([['Measurements<br/>in cm/inch', 'XS', 'S', 'M', 'L', 'XL'],
       ['Bust circ.', '92 / 37', '100 / 40', '108 / 43', '116 / 46', '124 / 49'],
       ['Length', '39 / 15', '40 / 16', '41 / 16', '42 / 17', '43 / 17'],
       ['Sleeve circ.', '48 - 36 / 19 - 14', '48 - 36 / 19 - 14', '48 - 36 / 19 - 14', '50 - 38 / 20 - 15', '50 - 38 / 20 - 15']],
      [90, 52, 52, 52, 52, 52]),
    Spacer(1, 10),
    T([['Measurements in cm', 'XXL', '3XL', '4XL', '5XL'],
       ['Bust circ.', '132 / 52', '140 / 55', '148 / 58', '156 / 61'],
       ['Length', '44 / 17', '45 / 18', '46 / 18', '47 / 19'],
       ['Sleeve circ.', '50 - 38 / 20 - 15', '52 - 40 / 20 - 16', '52 - 40 / 20 - 16', '52 - 40 / 20 - 16']],
      [90, 52, 52, 52, 52]),
    P('Materials', hd),
    P('Circular needles 8mm and 7mm with 80cm cables<br/>8mm crochet hook<br/>Scissors<br/>Darning needle<br/>Stitch markers<br/>5 buttons of any choice'),
    P('Yarn', hd),
    P(amounts + ' of super chunky yarn.'),
    P(lash + ' of fluffy lash yarn.'),
    P('Abbreviations', hd),
    P('sts = stitches ch = chain'),
    P('k2tog = knit two together RND = round'),
    PageBreak(),
    P('Body', hd),
    P('Using 8mm needles and long tail cast on, CO 60 (66, 72, 78, 84, 90, 96, 102, 108) sts.'),
    P('Row 1 (WS): Purl.'),
    P('Row 2 (RS): Knit.'),
    P('Rep rows 1-2 until the body measures 20 cm.'),
]
build('cloud-cardigan.pdf', fluffy)
print('ok3')

# --- Real-world quirks: cover page without text, "RW1:" rows, ALL-CAPS parts with
#     normal-case sub-parts, size-limited blocks ("XS / S / M"), "! tip !" notes,
#     wrapped table cells ending in "-", and "2XL" spelled differently from "XXL".
bold = ParagraphStyle('bold', parent=body, fontName='Helvetica-Bold')
caps = ParagraphStyle('caps', parent=body, fontName='Helvetica-Bold', fontSize=10, spaceBefore=12)
sub = ParagraphStyle('sub', parent=body, fontName='Helvetica-Bold', spaceBefore=10)
cell = lambda t: Paragraph(t, c9)
petal = [
    Spacer(1, 400), PageBreak(),  # cover photo page: no text
    P('Petal Cardigan', title),
    P('Intro', hd), P('A soft cardigan with a fluffy collar. Enjoy knitting!'),
    P('Gauge', hd), P('10cm x 10cm = 12 stitches x 16 rows on 8mm needles.'),
    P('4" x 4" = 12 stitches x 16 rows on US 11 needles.'),
    T([['Measurements', 'XS', 'S', 'M'],
       ['Bust circ.', '92 / 37', '100 / 40', '108 / 43'],
       ['Sleeve circ.', '48 - 36 / 19 - 14', '48 - 36 / 19 - 14', '50 - 38 / 20 - 15']],
      [90, 52, 52, 52]),
    Spacer(1, 6),
    T([['Measurements', 'L', 'XL', '2XL'],
       ['Bust circ.', '116 / 46', '124 / 49', '132 / 52'],
       ['Sleeve circ.', '50 - 38 / 20 - 15', '52 - 40 / 20 - 16', '52 - 40 / 20 - 16']],
      [90, 52, 52, 52]),
    P('Materials', hd),
    P('Circular needles 8mm / US 11<br/>Scissors<br/>Darning needle'),
    P('Yarn', hd),
    P(', '.join(f'{500 + 50*i}g / {500 + 50*i}m' for i in range(6)) + ' of chunky yarn.'),
    P('Feel free to use any other yarn with the same thickness!! You can find substitutes online.'),
    PageBreak(),
    P('THE BODY', caps),
    P('Needles: 8mm / US 11 circular needle.'),
    P('Cast on 60 (66, 72, 78, 84, 90) sts.'),
    P('RW1: p 60 (66, 72, 78, 84, 90) sts. Turn.'),
    P('RW2: k 60 (66, 72, 78, 84, 90) sts. Turn.'),
    P('rep RW1 - RW2 until you reach 30 (30, 30, 32, 32, 32) RWs.'),
    P('! If you want it longer, add more rows. !'),
    P('Right panel: take your shorter cable.'),
    P('Time to decrease to shape the neckline:<br/>Place st m in the first st.'),
    P('RW21/23/25: k2tog, k 26 (28, 30, 33, 35, 38) sts. Turn.'),
    P('End of the decreasing.'),
    P('BUTTON BAND', caps),
    P('XS / S / M', sub),
    P('RW1: k1p1 until end. Turn.'),
    P('L / XL / 2XL', sub),
    P('RW1: k1p1 until end, starting with p1. Turn.'),
    P('SLEEVES', caps),
    P('RND45 (45, 45, 46, 46, 46):'),
    P('XS/S/M: (k1, k2tog)x5.'),
    P('L/XL/2XL: (k1, k2tog, k1)x5.'),
]
build('petal-cardigan.pdf', petal)
print('ok4')
