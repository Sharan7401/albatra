const naturalOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function sortRows(rows, [column, direction]) {
  if (!column) return rows;
  return [...rows].sort((left, right) => {
    const a = left[column];
    const b = right[column];
    const blankA = a == null || a === '';
    const blankB = b == null || b === '';
    if (blankA || blankB) return Number(blankA) - Number(blankB);
    const order = typeof a === 'number' && typeof b === 'number'
      ? a - b : naturalOrder.compare(String(a), String(b));
    return order * direction;
  });
}

export function withinDates(value, from, through) {
  if (!from && !through) return true;
  const day = String(value ?? '').slice(0, 10);
  return Boolean(day && (!from || day >= from) && (!through || day <= through));
}

const cents = value => Math.round((Number(value) || 0) * 100);

export function postedAccountBalances(state, branch, from, through) {
  const balances = new Map();
  for (const entry of state.journal) {
    if (entry.status !== 'posted' || (branch !== 'all' && entry.branch_id !== branch) ||
      !withinDates(entry.date, from, through)) continue;
    for (const line of entry.lines || []) {
      const account = balances.get(line.account) || { name: line.account_name || line.account, debit: 0, credit: 0 };
      account.debit += cents(line.debit);
      account.credit += cents(line.credit);
      balances.set(line.account, account);
    }
  }
  return Array.from(balances, ([id, amounts]) => {
    const account = state.demoAccounts.find(record => record.id === id);
    return { id, number: account?.code || id, name: account?.name || amounts.name,
      account: account?.account_type || 'Unclassified', debit: amounts.debit / 100, credit: amounts.credit / 100,
      total: (amounts.debit - amounts.credit) / 100 };
  });
}

export function statementRows(balances, statement) {
  if (statement === 'trial-balance') return balances;
  if (statement === 'profit-loss') {
    const rows = balances.filter(row => ['Income', 'Expense'].includes(row.account))
      .map(row => ({ ...row, total: row.account === 'Income' ? -row.total : row.total }));
    const net = rows.reduce((value, row) => value + cents(row.total) * (row.account === 'Income' ? 1 : -1), 0);
    return [...rows, { id: 'net-result', account: 'Result', name: 'Net result', total: net / 100 }];
  }
  const rows = balances.filter(row => ['Asset', 'Liability', 'Equity'].includes(row.account))
    .map(row => ({ ...row, total: row.account === 'Asset' ? row.total : -row.total }));
  const earnings = balances.filter(row => ['Income', 'Expense'].includes(row.account))
    .reduce((value, row) => value - cents(row.total), 0);
  return [...rows, { id: 'cumulative-result', account: 'Equity', name: 'Cumulative posted result', total: earnings / 100 }];
}
