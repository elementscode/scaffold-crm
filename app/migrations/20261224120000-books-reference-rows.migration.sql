-- The rows the books start with in every environment: the chart of accounts.
--
-- The hooks of setup/packages.ts post to three of these accounts with the
-- ledger's own posting functions, which find each account by its code:
-- an invoice that is sent debits 1100 Accounts Receivable and credits 4000
-- Sales, and a payment debits 1010 Checking and credits 1100. The other
-- accounts are for entries a person posts by hand. Accounts are renamed and
-- added on the Accounts page.

insert into accountingLedger.accounts (
  code,
  name,
  kind
)
select
  first.code,
  first.name,
  first.kind
from (
  values
    ('1010', 'Checking', 'asset'),
    ('1100', 'Accounts Receivable', 'asset'),
    ('2000', 'Accounts Payable', 'liability'),
    ('3000', 'Owner''s Capital', 'equity'),
    ('3900', 'Retained Earnings', 'equity'),
    ('4000', 'Sales', 'income'),
    ('6000', 'Salaries and Commissions', 'expense'),
    ('6100', 'Software', 'expense'),
    ('6400', 'Marketing', 'expense'),
    ('6510', 'Rent', 'expense')
) as first (code, name, kind)
on conflict (code) do nothing;
