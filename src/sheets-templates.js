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
    },
    {
      id: 'profit-and-loss',
      name: 'Profit and loss',
      group: 'Business',
      about: 'See what your business earned, what it cost and what was left, quarter by quarter and for the whole year.',
      inside: ['Income, costs and profit for four quarters', 'Profit as a share of income', 'A chart of income and costs'],
      words: 'income statement accounting finance company',
      sheets() {
        const s = sheet('Profit and loss', 30, 12, { tab: '#0F5E74' });
        s.wide('A1:L1', 'Profit and loss', title('#0F5E74', 24)).wide('A2:L2', 'Type the amounts for each quarter. Totals and profit follow.', { fill: '#0F5E74', color: '#D6EEF4' });
        const top = ['Quarter 1', 'Quarter 2', 'Quarter 3', 'Quarter 4', 'Year'];
        const year = (from, count) => down(from, count, '=SUM(B#:E#)');
        s.put('A4', [['Income', ...top]], head('#0A4252'));
        s.put('A5', [
          ['Sales', 84200, 91500, 88300, 112400],
          ['Services', 21600, 24800, 26100, 29500],
          ['Other income', 1200, 900, 1500, 2100]
        ]).put('F5', year(5, 3));
        const sums = (name, from, to) => [name, ...['B', 'C', 'D', 'E', 'F'].map(col => `=SUM(${col}${from}:${col}${to})`)];
        s.put('A8', [sums('Total income', 5, 7)], { ...soft('#E3F2F6'), bold: true });
        s.put('A10', [['Costs', ...top]], head('#0A4252'));
        s.put('A11', [
          ['Goods bought', 33800, 36100, 35200, 44900],
          ['Wages', 38500, 38500, 40200, 42600],
          ['Rent', 9000, 9000, 9000, 9000],
          ['Power and water', 2100, 1800, 1900, 2300],
          ['Marketing', 3200, 4100, 2800, 5600],
          ['Insurance', 1450, 1450, 1450, 1450],
          ['Other costs', 1700, 1250, 1900, 2200]
        ]).put('F11', year(11, 7));
        s.put('A18', [sums('Total costs', 11, 17)], { ...soft('#E3F2F6'), bold: true });
        s.put('A20', [['Profit before tax', ...['B', 'C', 'D', 'E', 'F'].map(col => `=${col}8-${col}18`)]], head('#0F5E74'));
        s.put('A21', [['Share of income', ...['B', 'C', 'D', 'E', 'F'].map(col => `=IF(${col}8=0,0,${col}20/${col}8)`)]], { bold: true, color: '#0F5E74' });
        ['B5:F8', 'B11:F18', 'B20:F20'].forEach(range => s.style(range, money));
        s.style('B21:F21', share).style('B4:F4', { align: 'right' }).style('B10:F10', { align: 'right' });
        [6, 12, 14, 16].forEach(row => s.style(`A${row}:F${row}`, soft('#F4FAFB')));
        s.put('A24', [['For the chart', 'Income', 'Costs']], { ...soft('#E3F2F6'), bold: true });
        s.put('A25', [['Quarter 1', '=B8', '=B18'], ['Quarter 2', '=C8', '=C18'], ['Quarter 3', '=D8', '=D18'], ['Quarter 4', '=E8', '=E18']]).style('B24:C28', money);
        s.chart('quarters', 'column', 'Income and costs', 'A24:C28', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'kpi-dashboard',
      name: 'Key figures',
      group: 'Business',
      about: 'The numbers that matter on one page: six goals, how close you are and how the year is going.',
      inside: ['Four large figures at the top', 'Goals with colours for good and bad', 'A chart of sales by month'],
      words: 'kpi dashboard goals performance metrics report',
      sheets() {
        const s = sheet('Key figures', 32, 12, { tab: '#A01746' });
        s.wide('A1:L1', 'Key figures', title('#A01746', 24)).wide('A2:L2', 'Change the goals and the results below. The figures at the top follow.', { fill: '#A01746', color: '#FBDDE7' });
        const big = [
          ['A', 'B', 'Customers', '=MAX(C18:C29)', '#FBE7EE', '#A01746'],
          ['C', 'D', 'Sales', '=SUM(B18:B29)', '#E8EFFB', '#1F3F7D'],
          ['E', 'F', 'Goals reached', '=COUNTIF(E10:E15,"Reached")&" of 6"', '#E6F4EA', '#12703F'],
          ['G', 'H', 'Best month', '=INDEX(A18:A29,MATCH(MAX(B18:B29),B18:B29,0))', '#FFF3D6', '#7A5600']
        ];
        big.forEach(([from, to, name, formula, fill, color], at) => {
          s.wide(`${from}4:${to}4`, name, { fill, align: 'center', bold: true });
          s.wide(`${from}5:${to}6`, formula, { fill, color, align: 'center', bold: true, fontSize: 20, ...(at === 1 ? { numberFormat: 'currency' } : {}) });
        });
        s.put('A9', [['Goal', 'Result', 'Target', 'So far', 'State']], head('#6D0F30'));
        s.put('A10', [
          ['New customers', 412, 400],
          ['Orders on time, %', 96, 95],
          ['Answers within a day, %', 88, 90],
          ['Customer rating, out of 5', 4.6, 4.5],
          ['Goods sent back, fewer than', 14, 20],
          ['Website visits', 18450, 25000]
        ]);
        s.put('D10', down(10, 6, '=IF(C#=0,0,B#/C#)', '=IF(D#>=1,"Reached",IF(D#>=0.9,"Close","Behind"))'));
        s.put('D14', [['=IF(B14=0,1,C14/B14)']]);
        s.style('B9:E15', { align: 'center' }).style('D10:D15', share);
        s.rule('E10:E15', { type: 'equal', value: 'Reached', fill: '#DDF1E3', color: '#12703F' })
          .rule('E10:E15', { type: 'equal', value: 'Close', fill: '#FFF3D6', color: '#7A5600' })
          .rule('E10:E15', { type: 'equal', value: 'Behind', fill: '#FBDAD7', color: '#A32020' });
        s.put('A17', [['Month', 'Sales', 'Customers']], head('#6D0F30'));
        s.put('A18', [
          ['January', 31200, 820],
          ['February', 28900, 845],
          ['March', 33100, 870],
          ['April', 34100, 902],
          ['May', 36400, 941],
          ['June', 35200, 968],
          ['July', 32800, 990],
          ['August', 37900, 1034],
          ['September', 39600, 1078],
          ['October', 41200, 1115],
          ['November', 46800, 1173],
          ['December', 52300, 1232]
        ]);
        s.style('B18:B29', money).style('B17:C17', { align: 'right' }).style('C18:C29', { align: 'right' });
        times(6, index => s.style(`A${19 + index * 2}:C${19 + index * 2}`, soft('#FDF4F7')));
        s.chart('sales', 'column', 'Sales by month', 'A17:B29', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'event-budget',
      name: 'Event budget',
      group: 'Money',
      about: 'Plan what a wedding, a party or a conference costs, and see at once when a part goes over.',
      inside: ['Costs in groups, planned and real', 'What is paid and what is still to pay', 'A chart by group'],
      words: 'wedding party conference planning cost',
      sheets() {
        const s = sheet('Event', 28, 13, { tab: '#8A3FA0' });
        s.wide('A1:M1', 'Event budget', title('#8A3FA0', 24)).wide('A2:M2', 'Change the budget in the coloured cell. Tick what is paid.', { fill: '#8A3FA0', color: '#F1DDF7' });
        s.put('A4', [['Budget', 18000]], { ...soft('#F4E8F8'), bold: true });
        s.put('A5', [['Planned', '=SUM(C9:C22)'], ['Real so far', '=SUM(D9:D22)']], { bold: true });
        s.put('D4', [['Still to pay', '=SUMIF(F9:F22,FALSE,D9:D22)'], ['Left in the budget', '=B4-B6']], { ...soft('#F4E8F8'), bold: true });
        s.style('B4:B6', money).style('E4:E5', money);
        s.put('A8', [['Group', 'What', 'Planned', 'Real', 'Difference', 'Paid']], head('#5B2570'));
        s.put('A9', [
          ['Place', 'Hall for one day', 3800, 3800],
          ['Place', 'Chairs and tables', 650, 720],
          ['Food', 'Dinner for 80', 5600, 5450],
          ['Food', 'Drinks', 1400, 1520],
          ['Food', 'Cake', 480, 460],
          ['Music', 'Band', 1800, 1800],
          ['Music', 'Sound and lights', 550, 600],
          ['Looks', 'Flowers', 900, 1040],
          ['Looks', 'Candles and cloths', 260, 215],
          ['Photos', 'Photographer', 1500, 1500],
          ['Paper', 'Invitations', 320, 295],
          ['Travel', 'Bus for guests', 450, 480]
        ]);
        s.put('E9', down(9, 12, '=C#-D#')).put('F9', times(12, at => [at < 7 ? 'TRUE' : 'FALSE']));
        s.style('C9:E22', money).style('C8:E8', { align: 'right' }).style('F8:F22', { align: 'center' }).boxes('F9:F22');
        times(7, index => s.style(`A${10 + index * 2}:F${10 + index * 2}`, soft('#FBF5FD')));
        s.rule('E9:E22', { type: 'less', value: '0', color: '#B3261E' });
        s.put('H8', [['Group', 'Real']], head('#5B2570'));
        s.put('H9', ['Place', 'Food', 'Music', 'Looks', 'Photos', 'Paper', 'Travel'].map(name => [name])).put('I9', down(9, 7, '=SUMIF($A$9:$A$22,H#,$D$9:$D$22)'));
        s.style('I9:I15', money).style('I8', { align: 'right' });
        s.chart('groups', 'doughnut', 'Cost by group', 'H8:I15', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'attendance',
      name: 'Attendance',
      group: 'Work',
      about: 'Mark who is here, on leave or ill for two weeks. The days are counted for every person.',
      inside: ['Two weeks on one page', 'Choose here, leave or ill from a list', 'Totals for each person'],
      words: 'employee staff class register absence leave',
      sheets() {
        const s = sheet('Attendance', 24, 15, { tab: '#1C6B3C' });
        s.wide('A1:O1', 'Attendance', title('#1C6B3C', 24)).wide('A2:O2', 'Choose H for here, L for leave, S for sick and T for training.', { fill: '#1C6B3C', color: '#D5F0DF' });
        s.put('A4', [['First Monday', '2027-03-01']], { bold: true }).style('B4', { ...soft('#E6F4EA'), numberFormat: 'date' });
        const cols = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
        s.put('A6', [['Name', ...cols.map((_, at) => `=TEXT($B$4+${at + (at > 4 ? 2 : 0)},"ddd d")`), 'Here', 'Leave', 'Sick']], { ...head('#124A29'), align: 'center' }).style('A6', { align: 'left' });
        const marks = ['HHHHHHHHHH', 'HHLLLHHHHH', 'HHHHHHSSHH', 'HTTHHHHHHH', 'HHHHHLLLLL', 'SHHHHHHHTT', 'HHHHHHHHHL', 'HHHTTHHHHH'];
        s.put(
          'A7',
          ['Ana Ruiz', 'Ben Cole', 'Grace Webb', 'Ivy Chen', 'Leo Hart', 'Mei Tan', 'Oscar Lund', 'Sam Reid'].map((name, at) => [name, ...marks[at]])
        );
        s.put('L7', down(7, 8, '=COUNTIF(B#:K#,"H")+COUNTIF(B#:K#,"T")', '=COUNTIF(B#:K#,"L")', '=COUNTIF(B#:K#,"S")'));
        s.put('A16', [['Here on the day', ...cols.map(col => `=COUNTIF(${col}7:${col}14,"H")+COUNTIF(${col}7:${col}14,"T")`)]], { ...soft('#E6F4EA'), bold: true, align: 'center' }).style('A16', { align: 'left' });
        s.style('B7:N14', { align: 'center' }).style('L7:N14', { ...soft('#F3FAF5'), bold: true }).choices('B7:K14', ['H', 'L', 'S', 'T']);
        [
          ['L', '#FFF3D6', '#7A5600'],
          ['S', '#FBDAD7', '#A32020'],
          ['T', '#DCE8FB', '#1F3F7D']
        ].forEach(([value, fill, color]) => s.rule('B7:K14', { type: 'equal', value, fill, color }));
        s.freeze(6, 1);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'meal-planner',
      name: 'Meal planner',
      group: 'Home',
      about: 'Plan breakfast, lunch and dinner for the week, with the shopping list next to it.',
      inside: ['Seven days with three meals', 'A shopping list to tick off', 'What the week costs'],
      words: 'food menu groceries shopping week cooking',
      sheets() {
        const s = sheet('Meals', 24, 9, { tab: '#B3450F' });
        s.wide('A1:I1', 'Meal planner', title('#B3450F', 24)).wide('A2:I2', 'Plan the week on the left. Tick off the shopping on the right.', { fill: '#B3450F', color: '#FFE3D1' });
        s.put('A4', [['Day', 'Breakfast', 'Lunch', 'Dinner']], head('#7A2D08'));
        s.put('A5', [
          ['Monday', 'Porridge and berries', 'Tomato soup', 'Pasta with spinach'],
          ['Tuesday', 'Toast and eggs', 'Pasta salad', 'Chicken and rice'],
          ['Wednesday', 'Yoghurt and fruit', 'Chicken wraps', 'Vegetable curry'],
          ['Thursday', 'Porridge and apple', 'Curry from last night', 'Fish and potatoes'],
          ['Friday', 'Toast and jam', 'Cheese sandwich', 'Homemade pizza'],
          ['Saturday', 'Pancakes', 'Pizza from last night', 'Dinner with friends'],
          ['Sunday', 'Eggs and tomatoes', 'Roast vegetables', 'Soup and bread']
        ]);
        s.style('A5:A11', { bold: true, color: '#7A2D08' });
        [6, 8, 10].forEach(row => s.style(`A${row}:D${row}`, soft('#FDF3EC')));
        s.put('F4', [['Bought', 'Shopping', 'Amount', 'Price']], head('#7A2D08'));
        s.put('F5', [
          ['TRUE', 'Oats', '1 kg', 3.5],
          ['TRUE', 'Eggs', 'One dozen', 6.8],
          ['TRUE', 'Milk', '2 litres', 3.6],
          ['FALSE', 'Tomatoes', '1 kg', 5.9],
          ['FALSE', 'Spinach', '1 bag', 3.2],
          ['FALSE', 'Chicken', '800 g', 11.5],
          ['FALSE', 'Rice', '1 kg', 3.9],
          ['FALSE', 'Potatoes', '2 kg', 4.5],
          ['FALSE', 'Fish', '600 g', 16],
          ['FALSE', 'Cheese', '500 g', 8.4],
          ['FALSE', 'Fruit', '2 kg', 9]
        ]).boxes('F5:F20');
        s.style('F4:F20', { align: 'center' }).style('I5:I20', money).style('I4', { align: 'right' });
        times(8, index => s.style(`F${6 + index * 2}:I${6 + index * 2}`, soft('#FDF3EC')));
        s.put('H21', [['Total', '=SUM(I5:I20)'], ['Still to buy', '=SUMIF(F5:F20,FALSE,I5:I20)']], { ...soft('#FDEBE1'), bold: true }).style('I21:I22', money);
        s.wide('A13:D13', 'Notes', { bold: true, color: '#7A2D08' }).wide('A14:D14', 'Take the fish out of the freezer on Wednesday evening.', soft('#FDF3EC')).wide('A15:D15', 'Make extra curry: it is lunch on Thursday.', soft('#FDF3EC'));
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'mileage-log',
      name: 'Mileage log',
      group: 'Work',
      about: 'Write down every work trip. The distance and the amount to claim are worked out for you.',
      inside: ['Start and end of every trip', 'One rate that you can change', 'Totals by month'],
      words: 'car travel kilometres tax expenses vehicle',
      sheets() {
        const s = sheet('Trips', 28, 12, { tab: '#46536B' });
        s.wide('A1:L1', 'Mileage log', title('#46536B', 24)).wide('A2:L2', 'Type what the car shows before and after a trip. Check the right rate with your tax office.', { fill: '#46536B', color: '#E3E8F1' });
        s.put('A4', [['Rate for one km', 0.85]], { ...soft('#EEF1F6'), bold: true }).style('B4', money);
        s.put('D4', [['All kilometres', '=SUM(F7:F26)'], ['Amount to claim', '=SUM(G7:G26)']], { ...soft('#EEF1F6'), bold: true }).style('E5', money);
        s.put('A6', [['Date', 'From and to', 'Why', 'Start', 'End', 'Km', 'Amount']], head('#2F394C'));
        s.put('A7', [
          ['2027-03-02', 'Office to Geelong', 'Customer visit', 41200, 41276],
          ['2027-03-04', 'Geelong to office', 'Customer visit', 41276, 41352],
          ['2027-03-09', 'Office to airport', 'Collect a guest', 41410, 41437],
          ['2027-03-16', 'Office to Ballarat', 'Training', 41530, 41645],
          ['2027-04-01', 'Ballarat to office', 'Training', 41645, 41760],
          ['2027-04-08', 'Office to warehouse', 'Stock check', 41822, 41840],
          ['2027-04-20', 'Office to Bendigo', 'New customer', 41901, 42051],
          ['2027-05-05', 'Office to Geelong', 'Contract', 42160, 42236]
        ]);
        s.put('F7', down(7, 20, '=IF(OR(D#="",E#=""),"",E#-D#)', '=IF(F#="","",F#*$B$4)'));
        s.style('A7:A26', day).style('G7:G26', money).style('D6:G6', { align: 'right' }).style('D7:F26', { align: 'right' });
        times(10, index => s.style(`A${8 + index * 2}:G${8 + index * 2}`, soft('#F6F7FA')));
        s.put('I6', [['Month', 'Km', 'Amount']], head('#2F394C'));
        s.put('I7', [['March'], ['April'], ['May']]);
        s.put('J7', times(3, at => [`=SUMPRODUCT((MONTH($A$7:$A$14)=${at + 3})*($E$7:$E$14-$D$7:$D$14))`, `=J${7 + at}*$B$4`]));
        s.style('K7:K9', money).style('J6:K6', { align: 'right' }).style('J7:J9', { align: 'right' });
        s.chart('months', 'column', 'Kilometres by month', 'I6:J9', [0, 0, 10, 10]).freeze(6);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'class-schedule',
      name: 'Class schedule',
      group: 'School',
      about: 'See the lessons of the week in colour, with rooms, and count the hours for each subject.',
      inside: ['Monday to Friday, hour by hour', 'A colour for every subject', 'Hours for each subject'],
      words: 'timetable school university lessons student',
      sheets() {
        const s = sheet('Schedule', 26, 9, { tab: '#5B2570' });
        s.wide('A1:I1', 'Class schedule', title('#5B2570', 24)).wide('A2:I2', 'Write the name of a subject in a box. It takes the colour from the list.', { fill: '#5B2570', color: '#EBDDF3' });
        s.put('A4', [['Time', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']], { ...head('#42184F'), align: 'center' });
        s.put('A5', [
          ['08:30', 'Maths', 'English', 'Science', 'Maths', 'English'],
          ['09:30', 'Maths', 'History', 'Science', 'Art', 'History'],
          ['10:30', 'Break', 'Break', 'Break', 'Break', 'Break'],
          ['11:00', 'English', 'Science', 'Maths', 'English', 'Science'],
          ['12:00', 'History', 'Art', 'English', 'Science', 'Maths'],
          ['13:00', 'Lunch', 'Lunch', 'Lunch', 'Lunch', 'Lunch'],
          ['14:00', 'Sport', 'Maths', 'Art', 'History', 'Sport'],
          ['15:00', 'Sport', '', 'Music', '', 'Music']
        ]);
        s.style('A5:F12', { align: 'center' }).style('A5:A12', { ...soft('#F3EAF7'), bold: true });
        const subjects = [
          ['Maths', '#DCE8FB', '#1F3F7D'],
          ['English', '#FDEBE1', '#8A3A0E'],
          ['Science', '#DDF1E3', '#12552F'],
          ['History', '#FFF3D6', '#6B4B00'],
          ['Art', '#FBE0EA', '#8C1C4B'],
          ['Sport', '#D9F1F0', '#0E5452'],
          ['Music', '#E8DFF6', '#4D2A7A'],
          ['Break', '#ECEEF2', '#5A6172'],
          ['Lunch', '#ECEEF2', '#5A6172']
        ];
        subjects.forEach(([value, fill, color]) => s.rule('B5:F12', { type: 'equal', value, fill, color }));
        s.put('H4', [['Subject', 'Hours']], head('#42184F'));
        s.put('H5', subjects.slice(0, 7).map(([name]) => [name])).put('I5', down(5, 7, '=COUNTIF($B$5:$F$12,H#)'));
        subjects.slice(0, 7).forEach(([, fill, color], at) => s.style(`H${5 + at}:I${5 + at}`, { fill, color, bold: true }));
        s.put('H12', [['Together', '=SUM(I5:I11)']], { ...soft('#F3EAF7'), bold: true }).style('I4:I12', { align: 'center' });
        s.wide('A14:F14', 'Homework and tests', { bold: true, color: '#5B2570' });
        s.put('A15', [['Done', 'Subject']], head('#42184F')).wide('C15:E15', 'What', head('#42184F')).put('F15', 'By when', head('#42184F'));
        [
          ['TRUE', 'Maths', 'Page 42, numbers 1 to 8', '2027-03-02'],
          ['FALSE', 'English', 'Read chapter 3', '2027-03-04'],
          ['FALSE', 'History', 'Test on the 1800s', '2027-03-10'],
          ['FALSE', 'Art', 'Bring charcoal', '2027-03-11'],
          ['', '', '', ''],
          ['', '', '', ''],
          ['', '', '', '']
        ].forEach(([done, subject, what, when], at) =>
          s.put(`A${16 + at}`, [[done, subject]]).wide(`C${16 + at}:E${16 + at}`, what).put(`F${16 + at}`, when)
        );
        s.boxes('A16:A22').style('A15:A22', { align: 'center' }).style('F16:F22', day);
        return [s.done('sheet-1')];
      }
    },
    // The next three carry the figures of the workbooks in GridCraft (MIT, see THIRD_PARTY_NOTICES.md), laid out for Sheets.
    {
      id: 'sales-dashboard',
      name: 'Sales dashboard',
      group: 'Business',
      about: 'Four quarters for every region, how fast each one grows, and two charts that follow your numbers.',
      inside: ['Totals and growth by region', 'Best region and share of online sales', 'A column chart and a pie chart'],
      words: 'quarterly regions revenue report artcraft gridcraft',
      sheets() {
        const s = sheet('Sales', 40, 22, { tab: '#1F5FA8' });
        s.wide('A1:M1', 'Quarterly sales dashboard', title('#1F5FA8', 24)).wide('A2:M2', 'Change the white cells. Totals, growth and charts follow.', { fill: '#1F5FA8', color: '#DCE9F8' });
        s.put('A4', [['Region', 'Q1', 'Q2', 'Q3', 'Q4', 'Total', 'Growth']], { ...head('#143F70'), align: 'center' });
        s.put('A5', [
          ['North', 48200, 51340, 56010, 61870],
          ['South', 39150, 37980, 42400, 45120],
          ['East', 55300, 58910, 57230, 63480],
          ['West', 61020, 64400, 70150, 76390],
          ['Central', 28740, 31260, 33980, 36510],
          ['Online', 72410, 81630, 95220, 112840]
        ]);
        s.put('F5', down(5, 6, '=SUM(B#:E#)', '=IF(B#=0,0,E#/B#-1)'));
        s.put('A11', [['Total', '=SUM(B5:B10)', '=SUM(C5:C10)', '=SUM(D5:D10)', '=SUM(E5:E10)', '=SUM(F5:F10)', '=AVERAGE(G5:G10)']], { ...soft('#DCE9F8'), bold: true });
        s.style('B5:F11', money).style('G5:G11', share).style('A5:A11', { bold: true });
        s.rule('G5:G10', { type: 'greater', value: '0.25', fill: '#DDF1E3', color: '#12703F' });
        s.put('A14', [
          ['Best region', '=INDEX(A5:A10,MATCH(MAX(F5:F10),F5:F10,0))'],
          ['Average quarter', '=AVERAGE(B5:E10)'],
          ['Online share', '=F10/F11'],
          ['First to last quarter', '=E11/B11-1']
        ]);
        s.style('A14:A17', { ...soft('#F2F7FC'), bold: true }).style('B14:B17', { ...soft('#F2F7FC'), align: 'right' }).style('B15', money).style('B16:B17', share);
        s.chart('regions', 'column', 'Sales by region', 'A4:E10', [0, 0, 10, 10]);
        s.put('U4', [['Region', 'Total']], head('#143F70')).put('U5', down(5, 6, '=A#', '=F#')).style('V5:V10', money);
        s.chart('share', 'pie', 'Share of the year', 'U4:V10', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'household-budget',
      name: 'Household budget',
      group: 'Money',
      about: 'What you planned and what you spent on one page, with red where it was too much.',
      inside: ['Planned, spent and the difference', 'How much of each part is used', 'A chart that compares both'],
      words: 'monthly family home spending artcraft gridcraft',
      sheets() {
        const s = sheet('Budget', 30, 12, { tab: '#2F7D57' });
        s.wide('A1:L1', 'Household budget', title('#2F7D57', 24)).wide('A2:L2', 'One month. Change the plan and write down what you spent.', { fill: '#2F7D57', color: '#DDF1E6' });
        s.put('A4', [['Category', 'Budget', 'Spent', 'Difference', 'Used']], { ...head('#1F5A3D'), align: 'center' });
        s.put('A5', [
          ['Rent', 1850, 1850],
          ['Groceries', 620, 684.35],
          ['Utilities', 240, 212.8],
          ['Transport', 180, 203.5],
          ['Internet and phone', 95, 95],
          ['Insurance', 210, 210],
          ['Dining out', 200, 265.9],
          ['Entertainment', 120, 88.25],
          ['Savings', 600, 600],
          ['Art supplies', 150, 172.4]
        ]);
        s.put('D5', down(5, 10, '=B#-C#', '=IF(B#=0,0,C#/B#)'));
        s.put('A15', [['Total', '=SUM(B5:B14)', '=SUM(C5:C14)', '=SUM(D5:D14)', '=IF(B15=0,0,C15/B15)']], { ...soft('#DDF1E6'), bold: true });
        s.style('B5:D15', money).style('E5:E15', share);
        s.rule('D5:D14', { type: 'less', value: '0', fill: '#FBDAD7', color: '#A32020' });
        s.rule('E5:E14', { type: 'greater', value: '1', fill: '#FBDAD7', color: '#A32020' });
        s.chart('compare', 'bar', 'Budget and spent', 'A4:C14', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    },
    {
      id: 'gradebook-letters',
      name: 'Gradebook with letters',
      group: 'School',
      about: 'Four marks for every student, the average and a letter from A to F.',
      inside: ['Essay, midterm, project and final', 'The letter follows the average', 'The best marks stand out'],
      words: 'grades marks teacher students class artcraft gridcraft',
      sheets() {
        const s = sheet('Grades', 28, 11, { tab: '#6B4BA3' });
        s.wide('A1:K1', 'Gradebook', title('#6B4BA3', 24)).wide('A2:K2', 'Write in the four marks. The average and the letter follow.', { fill: '#6B4BA3', color: '#E9E1F6' });
        s.put('A4', [['Student', 'Essay', 'Midterm', 'Project', 'Final', 'Average', 'Grade']], { ...head('#4A3178'), align: 'center' });
        s.put('A5', [
          ['Amara Okafor', 92, 88, 95, 91],
          ['Bruno Silva', 78, 82, 74, 80],
          ['Chen Wei', 85, 91, 89, 94],
          ['Dana Kowalski', 67, 72, 80, 70],
          ['Elif Yılmaz', 98, 95, 97, 99],
          ['Farid Haddad', 74, 69, 71, 77],
          ['Grace Mensah', 88, 84, 90, 86],
          ['Hiro Tanaka', 59, 64, 70, 62]
        ]);
        s.put('F5', down(5, 8, '=ROUND(AVERAGE(B#:E#),1)', '=IF(F#>=90,"A",IF(F#>=80,"B",IF(F#>=70,"C",IF(F#>=60,"D","F"))))'));
        s.style('B5:G12', { align: 'center' }).style('G5:G12', { bold: true }).style('A5:A12', { bold: true });
        s.rule('G5:G12', { type: 'equal', value: 'A', fill: '#DDF1E3', color: '#12703F' }).rule('G5:G12', { type: 'equal', value: 'F', fill: '#FBDAD7', color: '#A32020' });
        s.put('A13', [['Class average', ...['B', 'C', 'D', 'E', 'F'].map(col => `=ROUND(AVERAGE(${col}5:${col}12),1)`)]], { ...soft('#E9E1F6'), bold: true });
        s.style('B13:F13', { align: 'center' });
        s.put('I4', [['Grade', 'Students']], head('#4A3178')).put('I5', ['A', 'B', 'C', 'D', 'F'].map((name, at) => [name, `=COUNTIF($G$5:$G$12,I${5 + at})`]));
        s.style('I4:J9', { align: 'center' });
        s.chart('letters', 'column', 'Students with each grade', 'I4:J9', [0, 0, 10, 10]);
        return [s.done('sheet-1')];
      }
    }
  ];

  // Where the charts go: beside or under the numbers, measured in the real window.
  const PLACES = {
    'sales-dashboard': { regions: { place: [20, 430, 560, 300] }, share: { place: [600, 430, 420, 300] } },
    'household-budget': { compare: { place: [640, 80, 440, 340] } },
    'gradebook-letters': { letters: { place: [640, 260, 380, 280] } },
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
    'grade-book': { grades: { place: [735, 250, 440, 290] } },
    'profit-and-loss': { quarters: { place: [770, 80, 480, 340] } },
    'kpi-dashboard': { sales: { place: [520, 390, 660, 300] } },
    'event-budget': { groups: { place: [785, 370, 440, 320] } },
    'mileage-log': { months: { place: [910, 260, 360, 280] } }
  };

  // These are narrow enough to stand upright. The others lie on their side. All of them fit the width of one page.
  const UPRIGHT = ['invoice', 'to-do-list', 'monthly-budget', 'household-budget'];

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
    for (const sheet of worksheets)
      sheet.extras = { ...sheet.extras, paper: { paper: 'A4', landscape: !UPRIGHT.includes(id), margins: 'narrow', scaling: 'columns' } };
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
