// Ready-made workbooks. The sums, charts, tick boxes and colour rules in them are ordinary ones, so everything can be changed.
// After a change here, run "npm run templates:pictures": the pictures on the New page have to show what opens.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetsTemplates = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  /* ---------- building a sheet ---------- */
  const spot = address => {
    const [, letters, row] = /^([A-Z]+)(\d+)$/.exec(address);
    return {
      row: Number(row) - 1,
      col: [...letters].reduce((sum, sign) => sum * 26 + sign.charCodeAt(0) - 64, 0) - 1
    };
  };
  const letter = col => (col > 25 ? String.fromCharCode(64 + Math.floor(col / 26)) : '') + String.fromCharCode(65 + (col % 26));
  const area = written => {
    const [from, to = from] = written.split(':').map(spot);
    return { top: from.row, left: from.col, bottom: to.row, right: to.col };
  };

  // Every cell starts white, so the sheet looks like a finished page instead of a grid.
  function sheet(name, rows, columns, { tab, ink = '#262B38' } = {}) {
    const cells = Array.from({ length: rows }, () => Array(columns).fill(''));
    const styles = {};
    const extras = {
      merges: [],
      rules: [],
      charts: [],
      checks: [],
      lists: [],
      comments: {}
    };
    const each = (written, act) => {
      const { top, left, bottom, right } = area(written);
      for (let row = top; row <= bottom; row += 1) for (let col = left; col <= right; col += 1) act(row, col);
    };
    const paint = (written, look) =>
      each(written, (row, col) => {
        const address = `${letter(col)}${row + 1}`;
        styles[address] = { ...styles[address], ...look };
      });
    paint(`A1:${letter(columns - 1)}${rows}`, { fill: '#FFFFFF', color: ink });
    const made = {
      style(written, look) {
        paint(written, look);
        return made;
      },
      // Puts rows of values from one cell on. null leaves a cell alone.
      put(address, values, look) {
        const list = Array.isArray(values) ? values : [[values]];
        const { row, col } = spot(address);
        list.forEach((line, down) =>
          line.forEach((value, across) => {
            if (value !== null) cells[row + down][col + across] = String(value);
          })
        );
        if (look) paint(`${address}:${letter(col + Math.max(...list.map(line => line.length)) - 1)}${row + list.length}`, look);
        return made;
      },
      // One text across several cells.
      wide(written, value, look) {
        const from = written.split(':')[0];
        extras.merges.push(area(written));
        paint(written, look);
        return made.put(from, value);
      },
      rule(written, rule) {
        extras.rules.push({ range: area(written), ...rule });
        return made;
      },
      chart(id, type, title, written, [x, y, width, height]) {
        extras.charts.push({
          id,
          type,
          title,
          range: area(written),
          place: { x, y, width, height }
        });
        return made;
      },
      boxes(written) {
        extras.checks.push(area(written));
        return made;
      },
      choices(written, choices) {
        extras.lists.push({ range: area(written), choices });
        return made;
      },
      freeze(count, across = 0) {
        extras.frozen = { rows: count, columns: across };
        return made;
      },
      done: id => ({
        id,
        name,
        cells,
        styles,
        autoFilter: { enabled: false, filters: {} },
        tables: [],
        ...(tab ? { tabColour: tab } : {}),
        extras: Object.fromEntries(Object.entries(extras).filter(([, value]) => (Array.isArray(value) ? value.length : Object.keys(value).length)))
      })
    };
    return made;
  }
  const money = { numberFormat: 'currency', align: 'right' };
  const share = { numberFormat: 'percent', align: 'right' };
  const day = { numberFormat: 'date', align: 'center' };
  const title = (colour, size = 22) => ({
    fill: colour,
    color: '#FFFFFF',
    bold: true,
    fontSize: size,
    fontFamily: 'Archivo'
  });
  const head = colour => ({ fill: colour, color: '#FFFFFF', bold: true });
  const soft = colour => ({ fill: colour });
  const times = (count, make) => Array.from({ length: count }, (_, index) => make(index));
  // The same formula on many rows: # stands for the number of the row.
  const down = (from, count, ...formulas) => times(count, index => formulas.map(formula => formula.replaceAll('#', String(from + index))));

  /* ---------- the workbooks ---------- */
  const LIST = [
    {
      id: 'monthly-budget',
      name: 'Monthly budget',
      group: 'Money',
      about: 'See what comes in, what goes out and what is left. Fill in the plan and the real amounts, and the rest is worked out for you.',
      inside: ['Income and spending, planned and real', 'What is left at the end of the month', 'A chart of where the money goes'],
      words: 'household personal finance income expenses',
      sheets() {
        const s = sheet('Budget', 30, 11, { tab: '#12703F' });
        s.wide('A1:K1', 'Monthly budget', title('#12703F', 24)).wide('A2:K2', 'Fill in the white cells. The totals and the chart change by themselves.', {
          fill: '#12703F',
          color: '#D5F0DF'
        });
        s.wide('A4:B4', 'Money in', {
          ...soft('#E6F4EA'),
          align: 'center',
          bold: true
        })
          .wide('D4:E4', 'Money out', {
            ...soft('#FDEBE1'),
            align: 'center',
            bold: true
          })
          .wide('G4:H4', 'Left over', {
            ...soft('#E8EFFB'),
            align: 'center',
            bold: true
          });
        const big = {
          fontSize: 18,
          bold: true,
          align: 'center',
          numberFormat: 'currency'
        };
        s.wide('A5:B5', '=B12', {
          ...soft('#E6F4EA'),
          ...big,
          color: '#12703F'
        })
          .wide('D5:E5', '=B29', {
            ...soft('#FDEBE1'),
            ...big,
            color: '#B3450F'
          })
          .wide('G5:H5', '=B12-B29', {
            ...soft('#E8EFFB'),
            ...big,
            color: '#1F3F7D'
          });
        s.put('A7', [['Income', 'Real', 'Planned', 'Difference']], head('#12703F'));
        s.put('A8', [
          ['Salary', 4200, 4200],
          ['Second job', 540, 600],
          ['Family payments', 250, 250],
          ['Other', 65, 0]
        ]);
        s.put('D8', down(8, 4, '=B#-C#')).put('A12', [['Total income', '=SUM(B8:B11)', '=SUM(C8:C11)', '=SUM(D8:D11)']], { ...soft('#E6F4EA'), bold: true });
        s.put('A14', [['Spending', 'Real', 'Planned', 'Difference']], head('#12703F'));
        s.put('A15', [
          ['Rent or mortgage', 1650, 1650],
          ['Groceries', 765, 720],
          ['Electricity and gas', 164, 180],
          ['Water', 58, 60],
          ['Phone and internet', 120, 120],
          ['Car and fuel', 291, 260],
          ['Public transport', 62, 80],
          ['Insurance', 210, 210],
          ['Health', 45, 90],
          ['Children', 225, 200],
          ['Eating out', 198, 160],
          ['Clothes', 74, 100],
          ['Savings', 500, 500],
          ['Other', 86, 100]
        ]);
        s.put('D15', down(15, 14, '=C#-B#')).put('A29', [['Total spending', '=SUM(B15:B28)', '=SUM(C15:C28)', '=SUM(D15:D28)']], {
          ...soft('#FDEBE1'),
          bold: true
        });
        s.style('B8:D12', money);
        s.style('B15:D29', money);
        s.style('B7:D7', { align: 'right' });
        s.style('B14:D14', { align: 'right' });
        ['D8:D12', 'D15:D29'].forEach(range => s.rule(range, { type: 'less', value: '0', color: '#B3261E' }));
        s.rule('B15:B28', { type: 'bars', fill: '#F6C9AE' });
        s.chart('spending', 'doughnut', 'Where the money goes', 'A15:A28', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'expense-tracker',
      name: 'Expense tracker',
      group: 'Money',
      about: 'Write down every purchase in one list. The totals for each category and the chart are always up to date.',
      inside: ['A list with date, shop, category and amount', 'Drop-down list of categories', 'Totals for each category with a chart'],
      words: 'spending receipts tax purchases',
      sheets() {
        const s = sheet('Expenses', 26, 12, { tab: '#B3450F' });
        s.wide('A1:L1', 'Expense tracker', title('#B3450F', 24)).wide('A2:L2', 'Add a line for every purchase. Choose the category from the list.', {
          fill: '#B3450F',
          color: '#FFE3D1'
        });
        s.put('A4', [['Date', 'Where', 'What', 'Category', 'Amount']], head('#7A2D08'));
        s.put('A5', [
          ['2027-03-01', 'Corner Market', 'Weekly shopping', 'Food', 124.6],
          ['2027-03-02', 'City Trains', 'Monthly ticket', 'Transport', 88],
          ['2027-03-03', 'Bright Power', 'Electricity bill', 'Home', 142.35],
          ['2027-03-05', 'Paper and Ink', 'Printer paper', 'Work', 19.9],
          ['2027-03-06', 'Green Bowl', 'Lunch with Sam', 'Eating out', 41.5],
          ['2027-03-08', 'Corner Market', 'Weekly shopping', 'Food', 98.15],
          ['2027-03-09', 'Fuel Stop', 'Petrol', 'Transport', 67.4],
          ['2027-03-11', 'Tool Shed', 'Light bulbs', 'Home', 23.8],
          ['2027-03-12', 'Page Turner', 'Two books', 'Fun', 52],
          ['2027-03-14', 'Corner Market', 'Weekly shopping', 'Food', 110.75],
          ['2027-03-15', 'Family Clinic', 'Check-up', 'Health', 45],
          ['2027-03-18', 'Star Cinema', 'Film night', 'Fun', 36]
        ]);
        s.style('A5:A26', day).style('E5:E26', money);
        times(11, index => s.style(`A${6 + index * 2}:E${6 + index * 2}`, soft('#FDF3EC')));
        s.choices('D5:D26', ['Food', 'Transport', 'Home', 'Work', 'Eating out', 'Health', 'Fun', 'Other']);
        s.put('G4', [['Category', 'Total', 'Share']], head('#7A2D08'));
        s.put(
          'G5',
          ['Food', 'Transport', 'Home', 'Work', 'Eating out', 'Health', 'Fun', 'Other'].map(name => [name])
        );
        s.put('H5', down(5, 8, '=SUMIF($D$5:$D$26,G#,$E$5:$E$26)', '=IF($H$13=0,0,H#/$H$13)'));
        s.put('G13', [['Total', '=SUM(H5:H12)', '=SUM(I5:I12)']], {
          ...soft('#FDEBE1'),
          bold: true
        });
        s.style('H5:H13', money).style('I5:I13', share);
        s.rule('H5:H12', { type: 'bars', fill: '#F6C9AE' }).freeze(4);
        s.chart('totals', 'bar', 'Spending by category', 'G4:H12', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'savings-goal',
      name: 'Savings goal',
      group: 'Money',
      about: 'Pick a goal and a date. See how much to put away each month and how far you have come.',
      inside: ['Goal, date and amount per month', 'Twelve months, planned and real', 'A line chart of your progress'],
      words: 'holiday house deposit saving',
      sheets() {
        const s = sheet('Savings', 24, 11, { tab: '#14706E' });
        s.wide('A1:K1', 'Savings goal', title('#14706E', 24)).wide(
          'A2:K2',
          'Change the goal and the start amount. Then fill in what you really saved each month.',
          { fill: '#14706E', color: '#D5EFEE' }
        );
        s.put('A4', [['What I am saving for', 'A trip to Japan']])
          .put('A5', [['How much I need', 6000]])
          .put('A6', [['What I have now', 600]])
          .put('A7', [['Months to save', 12]]);
        s.put('A8', [['To save each month', '=(B5-B6)/B7']], { bold: true });
        s.style('A4:B8', soft('#E3F3F2'))
          .style('A4:A8', { bold: true, color: '#14504E' })
          .style('B4:B8', { align: 'right' })
          .style('B5:B6', money)
          .style('B8', { ...money, color: '#14706E', bold: true });
        s.wide('D4:F4', 'Saved so far', {
          ...soft('#E3F3F2'),
          align: 'center',
          bold: true
        }).wide('D5:F6', '=B6+SUM(C11:C22)', {
          ...soft('#E3F3F2'),
          align: 'center',
          bold: true,
          fontSize: 22,
          color: '#14706E',
          numberFormat: 'currency'
        });
        s.wide('D7:F8', '=TEXT(D5/B5,"0%")&" of the goal"', {
          ...soft('#E3F3F2'),
          align: 'center',
          color: '#14504E'
        });
        s.put('A10', [['Month', 'Planned', 'Really saved', 'Total planned', 'Total saved']], head('#14504E'));
        const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        s.put(
          'A11',
          months.map(name => [name])
        );
        s.put('B11', down(11, 12, '=$B$8'));
        s.put('C11', [[450], [480], [400], [520], [450], [300]]);
        s.put('D11', down(11, 12, '=$B$6+SUM($B$11:B#)', '=IF(C#="","",$B$6+SUM($C$11:C#))'));
        s.style('B11:E22', money).style('B10:E10', { align: 'right' });
        times(6, index => s.style(`A${12 + index * 2}:E${12 + index * 2}`, soft('#F3FAF9')));
        s.chart('progress', 'line', 'Planned and saved', 'D10:E22', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'loan-calculator',
      name: 'Loan calculator',
      group: 'Money',
      about: 'Work out the payment for a home, car or personal loan, and see how the balance falls year by year.',
      inside: ['Monthly payment and total interest', 'Balance at the end of every year', 'A chart of what you still owe'],
      words: 'mortgage repayments interest car bank',
      sheets() {
        const s = sheet('Loan', 30, 11, { tab: '#1F3F7D' });
        s.wide('A1:K1', 'Loan calculator', title('#1F3F7D', 24)).wide(
          'A2:K2',
          'Change the three blue cells. This is a guide only: ask your bank for the exact amounts.',
          { fill: '#1F3F7D', color: '#DBE6FB' }
        );
        s.put('A4', [
          ['Amount of the loan', 450000],
          ['Interest for one year', 0.058],
          ['Years', 25]
        ]);
        s.style('A4:A6', { bold: true }).style('B4:B6', { fill: '#DCE8FB', bold: true, align: 'right' }).style('B4', money).style('B5', share);
        s.put('A8', [
          ['Payment each month', '=-PMT(B5/12,B6*12,B4)'],
          ['Number of payments', '=B6*12'],
          ['Paid in total', '=B8*B9'],
          ['Interest in total', '=B10-B4']
        ]);
        s.style('A8:B11', { ...soft('#F1F5FD'), bold: true })
          .style('B8', { ...money, color: '#1F3F7D' })
          .style('B9', { align: 'right' })
          .style('B10:B11', money);
        s.put('D4', [['Year', 'Paid in the year', 'Still to pay']], head('#1F3F7D'));
        s.put('D5', down(5, 25, '=IF(ROW()-4<=$B$6,ROW()-4,"")', '=IF(D#="","",$B$8*12)', '=IF(D#="","",MAX(0,-FV($B$5/12,D#*12,-$B$8,$B$4)))'));
        s.style('D5:D29', { align: 'center' }).style('E5:F29', money).style('E4:F4', { align: 'right' });
        times(12, index => s.style(`D${6 + index * 2}:F${6 + index * 2}`, soft('#F1F5FD')));
        s.chart('balance', 'area', 'What is still to pay', 'F4:F29', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'invoice',
      name: 'Invoice',
      group: 'Business',
      about: 'An invoice that adds itself up. Type the number and the price, and the amounts, GST and total follow.',
      inside: ['Your details and your customer’s details', 'Amounts, GST and total by formula', 'Payment details at the bottom'],
      words: 'bill tax gst customer',
      sheets() {
        const s = sheet('Invoice', 31, 7, { tab: '#4D2A7A' });
        s.wide('A1:D1', 'Invoice', { ...title('#4D2A7A', 28) }).wide('E1:G1', 'Example Company', { ...title('#4D2A7A', 15), align: 'right' });
        s.wide('A2:D2', 'Number 1001', {
          fill: '#4D2A7A',
          color: '#E6DBF5'
        }).wide('E2:G2', '1 Example Road, Brisbane QLD 4000', {
          fill: '#4D2A7A',
          color: '#E6DBF5',
          align: 'right'
        });
        s.put('A4', [['Bill to'], ['Customer name'], ['24 Example Avenue'], ['Brisbane QLD 4000']]).style('A4', { bold: true, color: '#6A3FA0' });
        s.put('E4', [
          ['Invoice date', null, '2027-03-01'],
          ['Days to pay', null, 14],
          ['Due date', null, '=G4+G5']
        ]).style('E4:E6', { bold: true, color: '#6A3FA0' });
        s.style('G4:G6', { align: 'right' }).style('G4', { numberFormat: 'date' }).style('G6', { numberFormat: 'date', bold: true });
        s.put('A9', [['Item', 'What it is', '', '', 'Number', 'Price', 'Amount']], head('#4D2A7A'));
        s.put('A10', [
          ['Design', 'First plan for the garden', '', '', 1, 650],
          ['Planting', 'Two people, per hour', '', '', 12, 65],
          ['Plants', 'Native shrubs and grasses', '', '', 24, 14.5],
          ['Delivery', 'Soil and plants', '', '', 1, 45]
        ]);
        times(11, index =>
          s.wide(
            `B${10 + index}:D${10 + index}`,
            ['First plan for the garden', 'Two people, per hour', 'Native shrubs and grasses', 'Soil and plants'][index] || '',
            {}
          )
        );
        s.put('G10', down(10, 11, '=IF(OR(E#="",F#=""),"",E#*F#)'));
        times(5, index => s.style(`A${11 + index * 2}:G${11 + index * 2}`, soft('#F6F1FC')));
        s.style('E9:G9', { align: 'right' }).style('F10:G20', money).style('E10:E20', { align: 'right' });
        s.put('F22', [
          ['Subtotal', '=SUM(G10:G20)'],
          ['GST 10%', '=G22*0.1'],
          ['Total', '=G22+G23']
        ]);
        s.style('F22:F24', { align: 'right', bold: true })
          .style('G22:G24', money)
          .style('F24:G24', { ...head('#4D2A7A'), align: 'right' });
        s.wide('A26:G26', 'How to pay', { bold: true, color: '#6A3FA0' })
          .wide('A27:G27', 'Bank transfer to Example Company, BSB 000-000, account 0000 0000.', {})
          .wide('A28:G28', 'Use the invoice number as the reference.', {});
        s.wide('A30:G30', 'Thank you for your business.', {
          ...soft('#F1EAFA'),
          align: 'center',
          color: '#4D2A7A'
        });
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'sales-report',
      name: 'Sales report',
      group: 'Business',
      about: 'The year at a glance: total sales, the best month and how you did against the plan, with charts ready to show.',
      inside: ['Four key figures at the top', 'Twelve months against the plan', 'Two charts that follow your numbers'],
      words: 'dashboard kpi chart year revenue',
      sheets() {
        const s = sheet('Sales', 32, 13, { tab: '#1F3F7D' });
        s.wide('A1:M1', 'Sales report', title('#1F3F7D', 24)).wide('A2:M2', 'Type your own sales and plan in the table. Everything else follows.', {
          fill: '#1F3F7D',
          color: '#DBE6FB'
        });
        const tiles = [
          ['A', 'C', 'Sales this year', '=TEXT(SUM(B9:B20),"$#,##0")', '#E8EFFB', '#1F3F7D'],
          ['D', 'F', 'Against the plan', '=TEXT(SUM(B9:B20)/SUM(C9:C20)-1,"+0.0%;-0.0%")', '#E6F4EA', '#12703F'],
          ['G', 'I', 'Best month', '=INDEX(A9:A20,MATCH(MAX(B9:B20),B9:B20,0))', '#FFF3D6', '#8A5A00'],
          ['J', 'M', 'Average for a month', '=TEXT(AVERAGE(B9:B20),"$#,##0")', '#F1EAFA', '#4D2A7A']
        ];
        tiles.forEach(([from, to, label, value, fill, color]) => {
          s.wide(`${from}4:${to}4`, label, { fill, color, align: 'center' });
          s.wide(`${from}5:${to}6`, value, {
            fill,
            color,
            align: 'center',
            bold: true,
            fontSize: 20,
            fontFamily: 'Archivo'
          });
        });
        s.put('A8', [['Month', 'Sales', 'Plan', 'Difference']], head('#1F3F7D'));
        s.put('A9', [
          ['January', 31200, 30000],
          ['February', 28900, 30000],
          ['March', 33750, 31000],
          ['April', 34100, 32000],
          ['May', 36400, 33000],
          ['June', 35200, 34000],
          ['July', 32800, 34000],
          ['August', 37900, 35000],
          ['September', 39600, 36000],
          ['October', 41200, 38000],
          ['November', 46800, 42000],
          ['December', 52300, 48000]
        ]);
        s.put('D9', down(9, 12, '=B#-C#')).put('A21', [['Total', '=SUM(B9:B20)', '=SUM(C9:C20)', '=SUM(D9:D20)']], { ...soft('#E8EFFB'), bold: true });
        s.style('B9:D21', money).style('B8:D8', { align: 'right' });
        times(6, index => s.style(`A${10 + index * 2}:D${10 + index * 2}`, soft('#F6F8FE')));
        s.rule('D9:D21', { type: 'less', value: '0', color: '#B3261E' }).rule('D9:D21', { type: 'greater', value: '0', color: '#12703F' });
        s.chart('months', 'column', 'Sales and plan', 'A8:C20', [0, 0, 10, 10]);
        s.chart('trend', 'line', 'Sales month by month', 'A8:B20', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'stock-list',
      name: 'Stock list',
      group: 'Business',
      about: 'Know what is on the shelf and what to order. Items that are running low turn red by themselves.',
      inside: ['Number in stock and when to order', 'A warning when something runs low', 'The value of everything you have'],
      words: 'inventory warehouse shop products',
      sheets() {
        const s = sheet('Stock', 26, 9, { tab: '#8A5A00' });
        s.wide('A1:I1', 'Stock list', title('#8A5A00', 24)).wide('A2:I2', 'Change the numbers in stock. The state and the value follow.', {
          fill: '#8A5A00',
          color: '#FFF0CC'
        });
        s.put('A4', [
          ['Items', '=COUNTA(B8:B25)'],
          ['To order now', '=COUNTIF(H8:H25,"Order now")'],
          ['Value of the stock', '=SUM(G8:G25)']
        ]);
        s.style('A4:B6', { ...soft('#FFF3D6'), bold: true })
          .style('B4:B6', { align: 'right', color: '#8A5A00', fontSize: 13 })
          .style('B6', { numberFormat: 'currency' });
        s.put('A7', [['Code', 'Item', 'Where', 'In stock', 'Order at', 'Price', 'Value', 'State']], head('#5C3C00'));
        s.put('A8', [
          ['A-101', 'Notebook, A5', 'Shelf 1', 140, 50, 4.2],
          ['A-102', 'Notebook, A4', 'Shelf 1', 36, 50, 6.5],
          ['A-110', 'Blue pens, box of 12', 'Shelf 2', 82, 30, 8.9],
          ['A-111', 'Black pens, box of 12', 'Shelf 2', 18, 30, 8.9],
          ['B-201', 'Desk lamp', 'Shelf 4', 24, 10, 39],
          ['B-202', 'Desk mat', 'Shelf 4', 9, 10, 18.5],
          ['B-210', 'Paper tray', 'Shelf 5', 31, 15, 12.75],
          ['C-301', 'Printer paper, 500 sheets', 'Storeroom', 210, 80, 7.2],
          ['C-302', 'Envelopes, box of 100', 'Storeroom', 64, 40, 9.8],
          ['C-305', 'Packing tape', 'Storeroom', 22, 25, 3.6]
        ]);
        s.put('G8', down(8, 18, '=IF(B#="","",D#*F#)', '=IF(B#="","",IF(D#<=E#,"Order now","Enough"))'));
        s.style('F8:G25', money).style('D7:G7', { align: 'right' }).style('H8:H25', { align: 'center' });
        times(9, index => s.style(`A${9 + index * 2}:H${9 + index * 2}`, soft('#FFFBF0')));
        s.rule('H8:H25', {
          type: 'equal',
          value: 'Order now',
          fill: '#FBDAD7',
          color: '#A32020'
        })
          .rule('H8:H25', {
            type: 'equal',
            value: 'Enough',
            fill: '#DDF1E3',
            color: '#12703F'
          })
          .rule('D8:D25', { type: 'bars', fill: '#F3DDA6' })
          .freeze(7);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'project-timeline',
      name: 'Project timeline',
      group: 'Work',
      about: 'A timeline of a project, week by week. Change a date and the coloured bar moves with it.',
      inside: ['Tasks with person, start and length', 'Bars drawn from your dates', 'How far every task is'],
      words: 'gantt schedule plan tasks',
      sheets() {
        const s = sheet('Timeline', 22, 18, { tab: '#2B57A7' });
        s.wide('A1:R1', 'Project timeline', title('#2B57A7', 24)).wide('A2:R2', 'Change the start and the number of days. The bars draw themselves.', {
          fill: '#2B57A7',
          color: '#DBE6FB'
        });
        s.put('A4', [['The project starts on', '2027-03-01']])
          .style('A4', { bold: true })
          .style('B4', {
            numberFormat: 'date',
            fill: '#DCE8FB',
            bold: true,
            align: 'center'
          });
        s.put('A6', [['Task', 'Who', 'Start', 'Days', 'End', 'Done']], head('#1F3F7D')).style('C6:F6', { align: 'center' });
        s.put('A7', [
          ['Agree on the plan', 'Ana', '=$B$4', 7, null, 1],
          ['Choose suppliers', 'Ben', '=$B$4+7', 10, null, 1],
          ['First design', 'Mei', '=$B$4+10', 18, null, 0.8],
          ['Feedback round', 'Ana', '=$B$4+28', 7, null, 0.4],
          ['Final design', 'Mei', '=$B$4+35', 10, null, 0],
          ['Build', 'Oscar', '=$B$4+42', 24, null, 0],
          ['Test', 'Grace', '=$B$4+60', 12, null, 0],
          ['Train the team', 'Ben', '=$B$4+66', 10, null, 0],
          ['Open', 'Ana', '=$B$4+77', 3, null, 0]
        ]);
        s.put('E7', down(7, 14, '=IF(OR(C#="",D#=""),"",C#+D#-1)'));
        s.style('C7:C20', day)
          .style('D7:D20', { align: 'center' })
          .style('E7:E20', day)
          .style('F7:F20', { ...share, align: 'center' });
        s.put('G6', [times(12, index => `="Week "&${index + 1}`)], {
          ...head('#2B57A7'),
          align: 'center'
        });
        s.put('G5', [times(12, index => `=TEXT($B$4+${index * 7},"d mmm")`)], { align: 'center', color: '#5D6579', fontSize: 9 });
        s.put('G7', down(7, 14, ...times(12, index => `=IF($C#="","",IF(AND($C#<=$B$4+${index * 7 + 6},$E#>=$B$4+${index * 7}),1,""))`)));
        s.style('G7:R20', { color: '#FFFFFF' });
        times(7, index => s.style(`A${8 + index * 2}:R${8 + index * 2}`, soft('#F6F8FE')));
        s.rule('G7:R20', {
          type: 'equal',
          value: '1',
          fill: '#5B86D6',
          color: '#5B86D6'
        })
          .rule('F7:F20', { type: 'bars', fill: '#BFE3CB' })
          .freeze(6, 1);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'timesheet',
      name: 'Weekly timesheet',
      group: 'Work',
      about: 'Write down when you start, stop and rest. The hours, overtime and pay for the week are worked out.',
      inside: ['Start, break and end for every day', 'Ordinary hours and overtime', 'Pay for the week'],
      words: 'hours payroll employee work time',
      sheets() {
        const s = sheet('Timesheet', 22, 8, { tab: '#14706E' });
        s.wide('A1:H1', 'Weekly timesheet', title('#14706E', 24)).wide('A2:H2', 'Write times like 09:00 and 17:30.', { fill: '#14706E', color: '#D5EFEE' });
        s.put('A4', [
          ['Name', 'Your name'],
          ['Week starting', '2027-03-01'],
          ['Pay for an hour', 32.5],
          ['Hours in a day', 7.6]
        ]);
        s.style('A4:A7', { bold: true, color: '#14504E' })
          .style('B4:B7', { ...soft('#E3F3F2'), align: 'right' })
          .style('B5', { numberFormat: 'date' })
          .style('B6', { numberFormat: 'currency' });
        s.put('A9', [['Day', 'Date', 'Start', 'End', 'Break, hours', 'Hours', 'Overtime']], head('#14504E')).style('B9:G9', { align: 'center' });
        s.put('A10', down(10, 7, '=TEXT($B$5+ROW()-10,"dddd")', '=$B$5+ROW()-10'));
        s.put('C10', [
          ['09:00', '17:30', 0.5],
          ['09:00', '17:00', 0.5],
          ['08:30', '18:00', 1],
          ['09:00', '17:30', 0.5],
          ['09:00', '15:30', 0.5]
        ]);
        s.put('F10', down(10, 7, '=IF(OR(C#="",D#=""),0,ROUND((D#-C#)*24-E#,2))', '=MAX(0,F#-$B$7)'));
        s.style('B10:B16', day).style('C10:E16', { align: 'center' }).style('F10:G17', { align: 'center', numberFormat: 'number' });
        times(3, index => s.style(`A${11 + index * 2}:G${11 + index * 2}`, soft('#F3FAF9')));
        s.put('A17', [['Total', '', '', '', '=SUM(E10:E16)', '=SUM(F10:F16)', '=SUM(G10:G16)']], { ...soft('#E3F3F2'), bold: true }).style('E17', {
          align: 'center'
        });
        s.put(
          'A19',
          [
            ['Pay for ordinary hours', '=(F17-G17)*B6'],
            ['Overtime, one and a half times', '=G17*B6*1.5'],
            ['Pay for the week', '=B19+B20']
          ],
          { bold: true }
        );
        s.style('B19:B21', money).style('A21:B21', {
          ...head('#14706E'),
          fontSize: 13
        });
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'team-roster',
      name: 'Team roster',
      group: 'Work',
      about: 'Plan who works when. Every shift gets its own colour, and the hours for each person are counted.',
      inside: ['Seven days for up to twelve people', 'Choose a shift from a list', 'Days worked and hours for everyone'],
      words: 'shift schedule staff rota',
      sheets() {
        const s = sheet('Roster', 24, 11, { tab: '#6A3FA0' });
        s.wide('A1:K1', 'Team roster', title('#6A3FA0', 24)).wide('A2:K2', 'Click a day and choose a shift from the list.', {
          fill: '#6A3FA0',
          color: '#E6DBF5'
        });
        s.put('A4', [['Week starting', '2027-03-01']])
          .style('A4', { bold: true })
          .style('B4', {
            numberFormat: 'date',
            fill: '#F1EAFA',
            bold: true,
            align: 'center'
          });
        s.put('A6', [['Name', ...times(7, index => `=TEXT($B$4+${index},"ddd d mmm")`), 'Days', 'Hours']], { ...head('#4D2A7A'), align: 'center' }).style(
          'A6',
          { align: 'left' }
        );
        const E = 'Early';
        const L = 'Late';
        const N = 'Night';
        const O = 'Off';
        s.put('A7', [
          ['Ana Ruiz', E, E, E, E, E, O, O],
          ['Ben Cole', L, L, O, O, L, L, L],
          ['Grace Webb', N, N, N, O, O, N, N],
          ['Ivy Chen', E, O, O, L, L, E, E],
          ['Mei Tan', O, O, L, L, E, E, E],
          ['Oscar Lund', L, L, N, N, O, O, L],
          ['Sam Reid', O, E, E, E, N, N, O]
        ]);
        s.put(
          'I7',
          down(
            7,
            12,
            '=IF(A#="","",COUNTIF(B#:H#,"Early")+COUNTIF(B#:H#,"Late")+COUNTIF(B#:H#,"Night"))',
            '=IF(A#="","",COUNTIF(B#:H#,"Early")*$B$21+COUNTIF(B#:H#,"Late")*$B$22+COUNTIF(B#:H#,"Night")*$B$23)'
          )
        );
        s.style('B7:J18', { align: 'center' }).style('I7:J18', { bold: true }).choices('B7:H18', [E, L, N, O]);
        s.rule('B7:H18', {
          type: 'equal',
          value: E,
          fill: '#FFE9B8',
          color: '#6B4600'
        })
          .rule('B7:H18', {
            type: 'equal',
            value: L,
            fill: '#CFE0FA',
            color: '#1F3F7D'
          })
          .rule('B7:H18', {
            type: 'equal',
            value: N,
            fill: '#D9CBEF',
            color: '#3C1F66'
          })
          .rule('B7:H18', {
            type: 'equal',
            value: O,
            fill: '#EFEFF2',
            color: '#77777F'
          });
        s.put('A20', [['Shift', 'Hours', 'Time']], head('#4D2A7A'))
          .put('A21', [
            [E, 8, '6 am to 2 pm'],
            [L, 8, '2 pm to 10 pm'],
            [N, 8, '10 pm to 6 am']
          ])
          .style('B20:B23', { align: 'center' });
        s.freeze(6, 1);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'to-do-list',
      name: 'To-do list',
      group: 'Home',
      about: 'A simple list with tick boxes, priorities and dates. See at once how much is done.',
      inside: ['Tick boxes', 'High, medium and low in colour', 'How much is done so far'],
      words: 'tasks checklist',
      sheets() {
        const s = sheet('To do', 26, 8, { tab: '#A52A2A' });
        s.wide('A1:H1', 'To-do list', title('#A52A2A', 24)).wide('A2:H2', '=COUNTIF(A5:A26,TRUE)&" of "&COUNTA(B5:B26)&" done"', {
          fill: '#A52A2A',
          color: '#FBE0E0',
          fontSize: 13
        });
        s.put('A4', [['Done', 'What', 'Priority', 'By when', 'Notes']], head('#7C1F1F'));
        s.put('A5', [
          ['TRUE', 'Book the dentist', 'High', '2027-03-02', 'Ask for a morning'],
          ['TRUE', 'Pay the water bill', 'High', '2027-03-04', ''],
          ['FALSE', 'Buy a present for Leo', 'High', '2027-03-06', 'He likes puzzles'],
          ['FALSE', 'Fix the garden gate', 'Medium', '2027-03-13', 'New hinges are in the shed'],
          ['FALSE', 'Plan the long weekend', 'Medium', '2027-03-18', ''],
          ['FALSE', 'Return library books', 'Medium', '2027-03-20', ''],
          ['FALSE', 'Sort the photo boxes', 'Low', '2027-03-28', 'One box at a time'],
          ['FALSE', 'Clean out the garage', 'Low', '2027-04-03', '']
        ]);
        s.put(
          'A13',
          times(14, () => ['FALSE'])
        );
        s.boxes('A5:A26')
          .style('A5:A26', { align: 'center' })
          .style('A4', { align: 'center' })
          .style('C4:D26', { align: 'center' })
          .style('D5:D26', { numberFormat: 'date' });
        times(11, index => s.style(`A${6 + index * 2}:H${6 + index * 2}`, soft('#FDF6F6')));
        s.choices('C5:C26', ['High', 'Medium', 'Low'])
          .rule('C5:C26', {
            type: 'equal',
            value: 'High',
            fill: '#FBDAD7',
            color: '#A32020'
          })
          .rule('C5:C26', {
            type: 'equal',
            value: 'Medium',
            fill: '#FFE9B8',
            color: '#6B4600'
          })
          .rule('C5:C26', {
            type: 'equal',
            value: 'Low',
            fill: '#DDF1E3',
            color: '#12703F'
          })
          .freeze(4);
        s.style('F4:H4', head('#7C1F1F'));
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'habit-tracker',
      name: 'Habit tracker',
      group: 'Home',
      about: 'Tick off your habits every day and watch your week fill up.',
      inside: ['A tick box for every day', 'Your score for each habit', 'Your best day of the week'],
      words: 'health goals routine exercise',
      sheets() {
        const s = sheet('Habits', 18, 11, { tab: '#23713C' });
        s.wide('A1:K1', 'Habit tracker', title('#23713C', 24)).wide('A2:K2', 'Tick a box each time. Small steps count.', { fill: '#23713C', color: '#D5F0DF' });
        s.put('A4', [['Habit', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Days', 'Score']], { ...head('#1D4A2C'), align: 'center' }).style('A4', {
          align: 'left'
        });
        const T = 'TRUE';
        const F = 'FALSE';
        s.put('A5', [
          ['Drink six glasses of water', T, T, T, T, T, F, T],
          ['Walk for 30 minutes', T, F, T, T, F, T, T],
          ['Read ten pages', T, T, F, T, T, F, F],
          ['Stretch in the morning', F, T, T, F, T, F, F],
          ['In bed by half past ten', T, T, T, F, F, F, T],
          ['Call someone I love', F, F, T, F, F, T, T],
          ['', F, F, F, F, F, F, F],
          ['', F, F, F, F, F, F, F]
        ]);
        s.boxes('B5:H12').put('I5', down(5, 8, '=IF(A#="","",COUNTIF(B#:H#,TRUE))', '=IF(A#="","",I#/7)'));
        s.style('B5:J12', { align: 'center' }).style('J5:J12', { numberFormat: 'percent' }).style('I5:J12', { bold: true });
        times(4, index => s.style(`A${6 + index * 2}:J${6 + index * 2}`, soft('#F1F9F4')));
        s.put('A13', [['Ticks for the day', ...times(7, index => `=COUNTIF(${letter(index + 1)}5:${letter(index + 1)}12,TRUE)`), '=SUM(B13:H13)', '']], {
          ...soft('#E6F4EA'),
          bold: true,
          align: 'center'
        }).style('A13', { align: 'left' });
        s.rule('J5:J12', { type: 'bars', fill: '#A9DBB9' }).rule('B13:H13', {
          type: 'scale',
          fill: '#5DB57A'
        });
        s.wide('A15:K15', '="Your best day is "&INDEX(B4:H4,MATCH(MAX(B13:H13),B13:H13,0))&". Keep it up."', {
          ...soft('#E6F4EA'),
          color: '#1D4A2C',
          align: 'center',
          fontSize: 13
        });
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'calendar',
      name: 'Calendar',
      group: 'Home',
      about: 'A month on one page for any year. Type the month and the year, and the days move to the right place.',
      inside: ['Works for every month and year', 'Room to write under every day', 'Weekends in their own colour'],
      words: 'month year planner dates',
      sheets() {
        const s = sheet('Calendar', 18, 7, { tab: '#B3450F' });
        s.wide('A1:E1', '=TEXT(DATE(G2,G1,1),"mmmm yyyy")', title('#B3450F', 28)).wide('A2:E2', 'Change the month and the year on the right.', {
          fill: '#B3450F',
          color: '#FFE3D1'
        });
        s.put(
          'F1',
          [
            ['Month', 3],
            ['Year', 2027]
          ],
          { fill: '#B3450F', color: '#FFFFFF', bold: true, align: 'right' }
        ).style('G1:G2', {
          fill: '#FFF1E8',
          color: '#7A2D08',
          align: 'center'
        });
        s.put('A4', [['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']], { ...head('#7A2D08'), align: 'center', fontSize: 10 });
        times(6, week => {
          const row = 5 + week * 2;
          s.put(
            `A${row}`,
            [
              times(
                7,
                index =>
                  `=IF(AND(${week * 7 + index}>=WEEKDAY(DATE($G$2,$G$1,1),2)-1,${week * 7 + index}<WEEKDAY(DATE($G$2,$G$1,1),2)-1+DAY(DATE($G$2,$G$1+1,0))),${week * 7 + index}-WEEKDAY(DATE($G$2,$G$1,1),2)+2,"")`
              )
            ],
            {
              ...soft('#FFF1E8'),
              bold: true,
              fontSize: 14,
              color: '#7A2D08',
              align: 'left'
            }
          );
          s.style(`F${row}:G${row}`, soft('#FFDCC6'));
          s.style(`A${row + 1}:G${row + 1}`, { fontSize: 20 }).style(`F${row + 1}:G${row + 1}`, soft('#FFF8F3'));
        });
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'grade-book',
      name: 'Grade book',
      group: 'School',
      about: 'Keep the marks of a class. Averages and grades are worked out, and the chart shows how the class is going.',
      inside: ['Four tests with their own weight', 'Average and grade for every student', 'How many students have each grade'],
      words: 'teacher marks class students',
      sheets() {
        const s = sheet('Grades', 28, 13, { tab: '#2B57A7' });
        s.wide('A1:M1', 'Grade book', title('#2B57A7', 24)).wide('A2:M2', 'Marks are out of 100. Change the weight of a test in the yellow cells.', {
          fill: '#2B57A7',
          color: '#DBE6FB'
        });
        s.put('A4', [['Weight', 0.2, 0.2, 0.25, 0.35]], { bold: true }).style('B4:E4', { fill: '#FFF3D6', numberFormat: 'percent', align: 'center' });
        s.put('A5', [['Student', 'Test 1', 'Test 2', 'Project', 'Exam', 'Average', 'Grade']], { ...head('#1F3F7D'), align: 'center' }).style('A5', {
          align: 'left'
        });
        s.put('A6', [
          ['Aisha Khan', 88, 92, 95, 90],
          ['Ben Walsh', 64, 71, 68, 59],
          ['Chloe Martin', 79, 74, 88, 81],
          ['Daniel Osei', 55, 61, 70, 48],
          ['Emily Tran', 93, 89, 91, 96],
          ['Finn Murphy', 72, 68, 75, 70],
          ['Grace Liu', 85, 80, 78, 87],
          ['Harry Singh', 47, 52, 66, 44],
          ['Isla Brown', 76, 83, 80, 78],
          ['Jack Novak', 69, 73, 64, 72],
          ['Kira Rossi', 90, 86, 94, 88],
          ['Liam Scott', 58, 66, 71, 63]
        ]);
        s.put(
          'F6',
          down(6, 20, '=IF(COUNT(B#:E#)=0,"",ROUND(SUMPRODUCT(B#:E#,$B$4:$E$4),1))', '=IF(F#="","",LOOKUP(F#,{0,50,65,75,85},{"E","D","C","B","A"}))')
        );
        s.style('B6:G25', { align: 'center' }).style('F6:G25', { bold: true });
        times(10, index => s.style(`A${7 + index * 2}:G${7 + index * 2}`, soft('#F6F8FE')));
        s.put('A26', [['Class average', ...['B', 'C', 'D', 'E', 'F'].map(col => `=ROUND(AVERAGE(${col}6:${col}25),1)`), '']], {
          ...soft('#E8EFFB'),
          bold: true,
          align: 'center'
        }).style('A26', { align: 'left' });
        s.rule('B6:E25', { type: 'less', value: '50', color: '#B3261E' })
          .rule('G6:G25', {
            type: 'equal',
            value: 'A',
            fill: '#DDF1E3',
            color: '#12703F'
          })
          .rule('G6:G25', {
            type: 'equal',
            value: 'E',
            fill: '#FBDAD7',
            color: '#A32020'
          });
        s.put('I5', [['Grade', 'Students']], head('#1F3F7D'))
          .put('I6', [['A'], ['B'], ['C'], ['D'], ['E']])
          .put('J6', down(6, 5, '=COUNTIF($G$6:$G$25,I#)'))
          .style('I5:J10', { align: 'center' });
        s.chart('grades', 'column', 'Students with each grade', 'I5:J10', [0, 0, 10, 10]).freeze(5, 1);
        return [s.done('sheet-1')];
      }
    }
  ];

  // Where the charts go: beside or under the numbers, measured in the real window.
  const PLACES = {
    'monthly-budget': {
      spending: { range: 'A14:B28', place: [525, 160, 510, 360] }
    },
    'expense-tracker': { totals: { place: [660, 330, 440, 260] } },
    'savings-goal': { progress: { place: [775, 200, 440, 320] } },
    'loan-calculator': { balance: { place: [775, 80, 440, 320] } },
    'sales-report': {
      months: { place: [475, 160, 700, 270] },
      trend: { place: [475, 445, 700, 220] }
    },
    'grade-book': { grades: { place: [735, 250, 440, 290] } }
  };

  // The finished workbook, in the form that Sheets keeps.
  function build(id) {
    const item = LIST.find(other => other.id === id);
    if (!item) throw new Error('This template was not found.');
    const worksheets = item.sheets();
    for (const chart of worksheets.flatMap(({ extras }) => extras.charts || [])) {
      const { range, place } = PLACES[id][chart.id];
      const [x, y, width, height] = place;
      Object.assign(chart, { place: { x, y, width, height } }, range ? { range: area(range) } : {});
    }
    return {
      title: item.name,
      worksheets,
      activeWorksheetId: worksheets[0].id
    };
  }
  const items = LIST.map(({ id, name, group, about, inside, words }) => ({
    id,
    name,
    group,
    about,
    inside,
    words,
    pictures: 1
  }));
  return Object.freeze({ items: Object.freeze(items), build });
});
