const assert = require('node:assert/strict');
const test = require('node:test');
const engine = require('../src/formula.js');

// Works out one formula. `cells` are the cells around it; the formula itself sits far away in Z50.
function calc(formula, cells = [], context = {}) {
  const grid = cells.map(row => row.slice());
  while (grid.length < 50) grid.push([]);
  while (grid[49].length < 26) grid[49].push('');
  grid[49][25] = formula;
  return engine.calculateCell(grid, 49, 25, new Set(), context);
}
const is = (formula, expected, cells, context) => {
  const found = calc(formula, cells, context);
  if (typeof expected === 'number' && typeof found === 'number')
    assert.ok(Math.abs(found - expected) < 1e-9 * Math.max(1, Math.abs(expected)), `${formula} gave ${found}, not ${expected}`);
  else assert.equal(found, expected, formula);
};

test('sums follow the order Excel uses', () => {
  is('=1+2*3', 7);
  is('=(1+2)*3', 9);
  is('=-2^2', 4);
  is('=2^3^2', 64);
  is('=10%', 0.1);
  is('=200*10%', 20);
  is('=5-3-1', 1);
  is('="a"&1+1', 'a2');
  is('=1+1=2', true);
  is('=0.1+0.2', 0.3);
  is('=--TRUE', 1);
});

test('a function can be part of a longer sum', () => {
  const cells = [['1'], ['2'], ['3']];
  is('=SUM(A1:A3)+1', 7, cells);
  is('=SUM(A1:A3)/COUNT(A1:A3)*2', 4, cells);
  is('=ROUND(AVERAGE(A1:A3,10),2)', 4, cells);
});

test('fixed references read the same cells', () => {
  const cells = [
    ['5', '6'],
    ['7', '8']
  ];
  is('=$A$1+A$2+$B1', 18, cells);
  is('=SUM($A$1:$B$2)', 26, cells);
  is('=SUM(A:A)', 12, cells);
  is('=SUM(2:2)', 15, cells);
  is('=SUM($A:$A)', 12, cells);
});

test('each kind of mistake has its own name', () => {
  is('=1/0', '#DIV/0!');
  is('=NOSUCH(1)', '#NAME?');
  is('="a"+1', '#VALUE!');
  is('=NA()', '#N/A');
  is('=SQRT(-1)', '#NUM!');
  is('=#REF!+1', '#REF!');
  is('=A1+1', '#DIV/0!', [['=1/0']]);
  is('=SUM(A1:A2)', '#DIV/0!', [['1'], ['=1/0']]);
  is('=1+', '#ERROR!');
  is('=SUM(1,2', '#ERROR!');
});

test('a formula that reads itself is stopped, also through other cells', () => {
  assert.equal(engine.calculateCell([['=B1', '=A1']], 0, 0), '#CYCLE!');
  assert.equal(engine.calculateCell([['=SUM(A1:B1)', '1']], 0, 0), '#CYCLE!');
  assert.equal(engine.calculateCell([['=IF(TRUE,1,A1)']], 0, 0), 1);
});

test('a very long chain of cells is worked out without running out of room', () => {
  const cells = [['1'], ...Array.from({ length: 30000 }, (_, i) => [`=A${i + 1}+1`])];
  assert.equal(engine.calculateCell(cells, 30000, 0), 30001);
});

test('choices: IF, IFS, SWITCH, AND, OR, NOT, XOR and the IFERROR family', () => {
  is('=IF(A1>10,"big","small")', 'big', [['11']]);
  is('=IF(A1>10,"big")', false, [['1']]);
  is('=IF(FALSE,1/0,2)', 2);
  is('=IFS(A1<5,"low",A1<10,"mid",TRUE,"high")', 'mid', [['7']]);
  is('=IFS(FALSE,1)', '#N/A');
  is('=SWITCH(3,1,"one",3,"three","none")', 'three');
  is('=SWITCH(9,1,"one","none")', 'none');
  is('=AND(TRUE,1,2>1)', true);
  is('=OR(FALSE,0)', false);
  is('=NOT(0)', true);
  is('=XOR(TRUE,TRUE,TRUE)', true);
  is('=IFERROR(1/0,"none")', 'none');
  is('=IFNA(NA(),"gone")', 'gone');
  is('=IFNA(1/0,"gone")', '#DIV/0!');
  is('=ISERROR(1/0)', true);
  is('=ISBLANK(A1)', true, [['']]);
  is('=ISNUMBER(A1)', true, [['12']]);
  is('=ISTEXT(A1)', true, [['hello']]);
});

test('words and blanks in a range are skipped, and written values are not', () => {
  const cells = [['1', 'x', '', 'TRUE', '3']];
  is('=SUM(A1:E1)', 4, cells);
  is('=COUNT(A1:E1)', 2, cells);
  is('=COUNTA(A1:E1)', 4, cells);
  is('=COUNTBLANK(A1:E1)', 1, cells);
  is('=AVERAGE(A1:E1)', 2, cells);
  is('=SUM(1,"2",TRUE)', 4);
  is('=AVERAGE(B1)', '#DIV/0!', cells);
  is('=MAX(B1)', 0, cells);
  is('=PRODUCT(A1:E1)', 3, cells);
});

test('counting and adding with conditions', () => {
  const cells = [
    ['Rent', '900', 'Home'],
    ['Food', '300', 'Home'],
    ['Train', '120', 'Travel'],
    ['Flight', '450', 'Travel']
  ];
  is('=SUMIF(C1:C4,"Travel",B1:B4)', 570, cells);
  is('=SUMIF(B1:B4,">=300")', 1650, cells);
  is('=SUMIFS(B1:B4,C1:C4,"home",B1:B4,"<500")', 300, cells);
  is('=COUNTIF(A1:A4,"F*")', 2, cells);
  is('=COUNTIF(A1:A4,"?ood")', 1, cells);
  is('=COUNTIF(C1:C4,"<>Home")', 2, cells);
  is('=COUNTIFS(C1:C4,"Travel",B1:B4,">200")', 1, cells);
  is('=AVERAGEIF(C1:C4,"Home",B1:B4)', 600, cells);
  is('=AVERAGEIFS(B1:B4,C1:C4,"Nowhere")', '#DIV/0!', cells);
  is('=MAXIFS(B1:B4,C1:C4,"Travel")', 450, cells);
  is('=MINIFS(B1:B4,C1:C4,"Travel")', 120, cells);
  is('=SUMPRODUCT((C1:C4="Home")*B1:B4)', 1200, cells);
  is('=SUMPRODUCT(B1:B2,B1:B2)', 900000, cells);
});

test('looking things up', () => {
  const cells = [
    ['Code', 'Name', 'Price'],
    ['a1', 'Pen', '2'],
    ['b2', 'Book', '15'],
    ['c3', 'Bag', '40']
  ];
  is('=VLOOKUP("B2",A1:C4,3,FALSE)', 15, cells);
  is('=VLOOKUP("zz",A1:C4,3,FALSE)', '#N/A', cells);
  is('=VLOOKUP("a1",A1:C4,9,FALSE)', '#REF!', cells);
  is('=XLOOKUP("Bag",B2:B4,C2:C4)', 40, cells);
  is('=XLOOKUP("Hat",B2:B4,C2:C4,"not found")', 'not found', cells);
  is('=XLOOKUP(20,C2:C4,B2:B4,,-1)', 'Book', cells);
  is('=XLOOKUP(20,C2:C4,B2:B4,,1)', 'Bag', cells);
  is('=INDEX(A1:C4,3,2)', 'Book', cells);
  is('=INDEX(C2:C4,MATCH("c3",A2:A4,0))', 40, cells);
  is('=MATCH(16,C2:C4)', 2, cells);
  is('=HLOOKUP("Price",A1:C4,2,FALSE)', 2, cells);
  is('=VLOOKUP(16,C2:C4,1)', 15, cells);
  is('=CHOOSE(2,"a","b","c")', 'b');
  is('=SUM(OFFSET(C1,1,0,2,1))', 17, cells);
  is('=INDIRECT("B"&3)', 'Book', cells);
  is('=ROW(C4)*10+COLUMN(C4)', 43, cells);
  is('=ROWS(A1:C4)*COLUMNS(A1:C4)', 12, cells);
  is('=ADDRESS(2,3)', '$C$2');
});

test('rounding and other number work', () => {
  is('=ROUND(2.5,0)', 3);
  is('=ROUND(-2.5,0)', -3);
  is('=ROUND(1.005,2)', 1.01);
  is('=ROUND(1234,-2)', 1200);
  is('=ROUNDUP(2.11,1)', 2.2);
  is('=ROUNDDOWN(-2.19,1)', -2.1);
  is('=INT(-2.5)', -3);
  is('=TRUNC(-2.5)', -2);
  is('=MOD(-3,2)', 1);
  is('=MOD(3,0)', '#DIV/0!');
  is('=ABS(-4)', 4);
  is('=POWER(2,10)', 1024);
  is('=CEILING(7,5)', 10);
  is('=FLOOR(7,5)', 5);
  is('=MROUND(7,5)', 5);
  is('=LARGE(A1:C1,2)', 5, [['1', '5', '9']]);
  is('=SMALL(A1:C1,2)', 5, [['1', '5', '9']]);
  is('=RANK(5,A1:C1)', 2, [['1', '5', '9']]);
  is('=MEDIAN(1,5,9,11)', 7);
  is('=MODE(1,2,2,3)', 2);
  is('=STDEV(2,4,4,4,5,5,7,9)', 2.13808993529939);
  is('=VAR(1,2,3,4)', 1.66666666666667);
  is('=GCD(12,18)', 6);
  is('=LCM(4,6)', 12);
  is('=FACT(5)', 120);
  is('=COMBIN(5,2)', 10);
  is('=SUBTOTAL(9,A1:C1)', 15, [['1', '5', '9']]);
});

test('words', () => {
  is('=CONCAT(A1:B1,"!")', 'ab!', [['a', 'b']]);
  is('=TEXTJOIN(", ",TRUE,A1:C1)', 'a, c', [['a', '', 'c']]);
  is('=LEFT("Brightdesk",6)', 'Bright');
  is('=RIGHT("Brightdesk",4)', 'desk');
  is('=MID("Brightdesk",7,4)', 'desk');
  is('=LEN("hello")', 5);
  is('=UPPER("abc")&LOWER("DEF")&PROPER("jo blogs")', 'ABCdefJo Blogs');
  is('=TRIM("  a   b ")', 'a b');
  is('=SUBSTITUTE("a-b-c","-","+",2)', 'a-b+c');
  is('=REPLACE("abcdef",2,3,"X")', 'aXef');
  is('=FIND("b","abc")', 2);
  is('=FIND("B","abc")', '#VALUE!');
  is('=SEARCH("B?","abc")', 2);
  is('=VALUE("1,234.5")', 1234.5);
  is('=REPT("ab",3)', 'ababab');
  is('=EXACT("a","A")', false);
  is('=TEXTBEFORE("jo@mail.com","@")&"/"&TEXTAFTER("jo@mail.com","@")', 'jo/mail.com');
  is('=TEXT(1234.5,"#,##0.00")', '1,234.50');
  is('=TEXT(0.256,"0.0%")', '25.6%');
  is('=TEXT(DATE(2026,12,9),"d mmmm yyyy")', '9 December 2026');
  is('=TEXT(DATE(2026,12,9),"dd/mm/yy")', '09/12/26');
  is('=TEXT(-5,"$0.00")', '-$5.00');
  is('=CHAR(65)&CODE("A")', 'A65');
  is('="say ""hi"""', 'say "hi"');
});

test('dates count in days, as they do in Excel', () => {
  is('=DATE(2026,1,1)', 46023);
  is('=YEAR(A1)*10000+MONTH(A1)*100+DAY(A1)', 20261219, [['2026-12-19']]);
  is('=A1-B1', 18, [['2026-12-19', '2026-12-01']]);
  is('=A1-B1', 18, [['19/12/2026', '1/12/2026']], { dateOrder: 'dmy' });
  is('=DAY(A1)', 3, [['2/3/2026']], { dateOrder: 'mdy' });
  is('=TEXT(EDATE(DATE(2026,1,31),1),"yyyy-mm-dd")', '2026-02-28');
  is('=TEXT(EOMONTH(DATE(2028,1,15),1),"yyyy-mm-dd")', '2028-02-29');
  is('=WEEKDAY(DATE(2026,12,19))', 7);
  is('=WEEKDAY(DATE(2026,12,19),2)', 6);
  is('=NETWORKDAYS(DATE(2026,12,14),DATE(2026,12,20))', 5);
  is('=TEXT(WORKDAY(DATE(2026,12,18),1),"ddd d")', 'Mon 21');
  is('=DATEDIF(DATE(2000,5,20),DATE(2026,5,19),"Y")', 25);
  is('=DAYS(DATE(2026,12,25),DATE(2026,12,19))', 6);
  is('=HOUR(TIME(14,30,0))+MINUTE(TIME(14,30,0))', 44);
  is('=MAX(A1:B1)-MIN(A1:B1)', 18, [['2026-12-19', '2026-12-01']]);
  const now = calc('=TODAY()');
  const today = new Date();
  assert.equal(now, Math.round(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86400000) + 25569);
});

test('a result that is a date is known to be one', () => {
  const kind = (formula, cells) => engine.resultKind([[formula, ...(cells || [])]], 0, 0);
  assert.equal(kind('=TODAY()'), 'date');
  assert.equal(kind('=TODAY()+7'), 'date');
  assert.equal(kind('=B1+7', ['2026-12-19']), 'date');
  assert.equal(kind('=B1-C1', ['2026-12-19', '2026-12-01']), 'general');
  assert.equal(kind('=1+1'), 'general');
  assert.equal(kind('=YEAR(TODAY())'), 'general');
});

test('money and percentages typed with their signs are numbers', () => {
  is('=A1*B1', 120, [['$1,200', '10%']]);
  is('=SUM(A1:B1)', 1200.1, [['$1,200', '10%']]);
  is('=A1&""', '0123', [['0123']]);
});

test('one formula can fill many cells', () => {
  const cells = [
    ['=SEQUENCE(3,2)', ''],
    ['', ''],
    ['', '']
  ];
  const all = [0, 1, 2].map(row => [0, 1].map(col => engine.calculateCell(cells, row, col)));
  assert.deepEqual(all, [
    [1, 2],
    [3, 4],
    [5, 6]
  ]);
  assert.equal(engine.calculateCell([['=SEQUENCE(3)'], [''], ['x']], 0, 0), '#SPILL!');
  assert.equal(engine.calculateCell([['=SEQUENCE(3)'], [''], ['x']], 1, 0), '');
  assert.equal(engine.calculateCell([['=SEQUENCE(3)', '=SUM(A1:A3)'], ['', '=SUM(A1#)'], ['']], 0, 1), 6);
  assert.equal(engine.calculateCell([['=SEQUENCE(3)', '=SUM(A1:A3)'], ['', '=SUM(A1#)'], ['']], 1, 1), 6);
});

test('FILTER, SORT, UNIQUE and the newer array functions', () => {
  const cells = [
    ['pear', '3'],
    ['fig', '1'],
    ['pear', '2']
  ];
  is('=TEXTJOIN(",",TRUE,UNIQUE(A1:A3))', 'pear,fig', cells);
  is('=TEXTJOIN(",",TRUE,SORT(B1:B3,,-1))', '3,2,1', cells);
  is('=TEXTJOIN(",",TRUE,FILTER(B1:B3,A1:A3="pear"))', '3,2', cells);
  is('=FILTER(B1:B3,A1:A3="kiwi","none")', 'none', cells);
  is('=TEXTJOIN(",",TRUE,SORTBY(A1:A3,B1:B3))', 'fig,pear,pear', cells);
  is('=SUM(TAKE(B1:B3,2))', 4, cells);
  is('=SUM(DROP(B1:B3,1))', 3, cells);
  is('=COUNTA(VSTACK(A1:A3,B1:B3))', 6, cells);
  is('=INDEX(TRANSPOSE(A1:B3),2,3)', 2, cells);
  is('=SUM({1,2;3,4})', 10);
  is('=INDEX(TEXTSPLIT("a,b,c",","),1,2)', 'b');
});

test('LET and LAMBDA', () => {
  is('=LET(x,5,y,x*2,x+y)', 15);
  is('=LAMBDA(a,b,a*b)(3,4)', 12);
  is('=SUM(MAP({1,2,3},LAMBDA(n,n^2)))', 14);
  is('=REDUCE(0,{1,2,3},LAMBDA(a,n,a+n))', 6);
});

test('rarer finance and statistics functions', () => {
  is('=ROUND(PMT(5%/12,360,300000),2)', -1610.46);
  is('=ROUND(FV(5%/12,12,-100),2)', 1227.89);
  is('=ROUND(NPV(10%,100,100),4)', 173.5537);
  is('=ROUND(NORM.DIST(1,0,1,TRUE),4)', 0.8413);
  is('=ROUND(CORREL(A1:C1,A2:C2),4)', 1, [
    ['1', '2', '3'],
    ['2', '4', '6']
  ]);
  is('=BIN2DEC("1010")', 10);
  is('=ROMAN(14)', 'XIV');
  is('=PERCENTILE(A1:E1,0.5)', 3, [['1', '2', '3', '4', '5']]);
});

test('other sheets and tables by name', () => {
  const worksheets = [
    {
      id: 'a',
      name: 'Money',
      cells: [['Item', 'Cost'], ['Pen', '2'], ['Book', '15'], ['=SUM(Costs[Cost])']],
      tables: [
        {
          name: 'Costs',
          range: { top: 0, left: 0, bottom: 2, right: 1 },
          columns: ['Item', 'Cost'],
          headerRow: true
        }
      ]
    },
    {
      id: 'b',
      name: "Jo's plan",
      cells: [['=Money!B3+1', '=SUM(Costs[Cost])', "='Jo''s plan'!A1"]]
    }
  ];
  const at = (id, row, col) => engine.calculateCell(worksheets.find(s => s.id === id).cells, row, col, new Set(), { worksheets, activeWorksheetId: id });
  assert.equal(at('a', 3, 0), 17);
  assert.equal(at('b', 0, 0), 16);
  assert.equal(at('b', 0, 1), 17);
  assert.equal(at('b', 0, 2), 16);
  assert.equal(
    engine.calculateCell([['=Nowhere!A1']], 0, 0, new Set(), {
      worksheets,
      activeWorksheetId: 'x'
    }),
    '#REF!'
  );
});

test('at least 400 functions are ready, and every one named in the list can be called', () => {
  const names = engine.functionNames();
  assert.ok(names.length >= 400, String(names.length));
  for (const name of ['SUM', 'IF', 'XLOOKUP', 'SUMIFS', 'TODAY', 'FILTER', 'PMT', 'NORM.DIST']) assert.ok(names.includes(name), name);
  for (const name of names) assert.notEqual(calc(`=${name}()`), '#NAME?', name);
});
