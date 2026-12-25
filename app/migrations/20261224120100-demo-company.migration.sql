-- The demo: the sales team of a commercial refrigeration company, six
-- people, with twelve months of their deals, the companies and people they
-- sell to, what they logged, the line of each stage change on a deal's
-- timeline, their conversations, their tasks, and the invoices and books of
-- the deals they won. Every name, email and amount is
-- invented.
--
-- No date is written here. Each day and time is worked out when the
-- migration is applied, from today, so the team's history always ends on the
-- day the database was made. The database keeps time in GMT and cannot know
-- the app server's time zone, so today is counted eight hours behind GMT: the
-- day has then started everywhere in the Americas, and no row is dated in
-- the future there. To see another day, set demo.today before the migration
-- runs: set demo.today = '2027-03-15'.
--
-- Nothing is random. Each choice is made from the md5 of a key such as
-- 'deal:amount:17', so the same rows are written on every machine. The rows
-- agree with each other: every won deal has its invoice and its company is a
-- customer, every sent invoice and every payment has its journal entry, and
-- an unread count is the number of messages written after the person last
-- read.
--
-- The demo users are the ones app/demo/users.ts lists on the sign-in page.
-- Change both together.
/** @migration env=development */

create schema demoSeed;

-- The three anchors every day is counted from.
create table demoSeed.anchors as
select
  picked.today,
  date_trunc('week', picked.today)::date as thisWeek,
  date_trunc('month', picked.today)::date as thisMonth,
  picked.nowAt
from (
  select
    coalesce(setting.day, (now() - interval '8 hours')::date) as today,
    case
      when setting.day is null then now()
      else (setting.day + time '18:00')::timestamptz
    end as nowAt
  from (
    select nullif(current_setting('demo.today', true), '')::date as day
  ) setting
) picked;

-- A number from 0 up to 1 for a key, the same on every machine.
create function demoSeed.r(key text) returns float8
language sql immutable
as $$
  select (('x' || substr(md5(key), 1, 8))::bit(32)::bigint) / 4294967296.0
$$;

-- An id for a key, in the form of the ids the app makes.
create function demoSeed.id(key text) returns uuid
language sql immutable
as $$
  select (
    substr(hashed.h, 1, 8) || '-' || substr(hashed.h, 9, 4) || '-7' || substr(hashed.h, 14, 3)
    || '-8' || substr(hashed.h, 18, 3) || '-' || substr(hashed.h, 21, 12)
  )::uuid
  from (
    select md5(key) as h
  ) hashed
$$;

-- A Saturday or a Sunday as the Friday before it.
create function demoSeed.weekday(d date) returns date
language sql immutable
as $$
  select d - case extract(isodow from d)::int when 6 then 1 when 7 then 2 else 0 end
$$;

-- A time of the working day on a day. A time that has not come yet is one of
-- the last four hours instead, so nothing is dated after now. The
-- database keeps time in GMT, and 16:00 to 23:30 GMT is the working day from
-- New York to Los Angeles.
create function demoSeed.clock(d date, key text) returns timestamptz
language sql stable
as $$
  select least(
    (d + make_interval(mins => 960 + floor(demoSeed.r(key) * 450)::int))::timestamptz,
    a.nowAt - make_interval(mins => 10 + floor(demoSeed.r('late:' || key) * 240)::int)
  )
  from demoSeed.anchors a
$$;

-- THE TEAM.

create table demoSeed.users as
select
  v.n,
  demoSeed.id('user:' || v.email) as id,
  v.email,
  v.name,
  v.roles
from (
  values
    (1, 'rosalind@crm.test', 'Rosalind Penhaligon', array['sales', 'manager', 'admin']),
    (2, 'desmond@crm.test', 'Desmond Asante', array['sales', 'manager']),
    (3, 'imogen@crm.test', 'Imogen Ferreira', array['sales']),
    (4, 'kwame@crm.test', 'Kwame Petrakis', array['sales']),
    (5, 'odalys@crm.test', 'Odalys Zeller', array['sales']),
    (6, 'emre@crm.test', 'Emre Demirci', array['sales'])
) as v (n, email, name, roles);

insert into auth.roles (name)
select role.name
from unnest(array['sales', 'manager', 'admin']) as role (name)
on conflict (name) do nothing;

insert into auth.users (
  id,
  createdAt,
  updatedAt,
  email,
  name
)
select
  u.id,
  demoSeed.clock(a.today - 420, 'user:' || u.n),
  demoSeed.clock(a.today - 420, 'user:' || u.n),
  u.email,
  u.name
from demoSeed.users u
cross join demoSeed.anchors a;

insert into auth.userRoles (
  userId,
  roleId
)
select
  u.id,
  r.id
from demoSeed.users u
cross join lateral unnest(u.roles) as held (name)
join auth.roles r on r.name = held.name;

-- Every demo user's password is "demo-password".
insert into authPassword.passwords (
  userId,
  hash
)
select
  u.id,
  'scrypt$32768$8$1$sxKXcrhQMtvszAFA8fwf8g==$A0M3+40H4/UDC5FP9iWIUxvGTHscLWCwt226krKh1as='
from demoSeed.users u;

-- THE COMPANIES. 75 first words and 12 second words make 300 names, each
-- first word four times with four different second words.

create table demoSeed.firstWords as
select
  (w.i - 1)::int as i,
  w.word
from unnest(array[
  'Alderbrook', 'Amberline', 'Ashgrove', 'Bellhaven', 'Birchfield', 'Blackwater', 'Bramblewood', 'Brightwell',
  'Cedarholm', 'Cinderford', 'Clearbrook', 'Copperfield', 'Cresthaven', 'Dovecote', 'Dunmoor', 'Eastmoor',
  'Elmhurst', 'Emberly', 'Fairmount', 'Fernhill', 'Flintrock', 'Foxhollow', 'Gladstone', 'Goldcrest',
  'Graniteview', 'Greenmantle', 'Harborline', 'Hawksworth', 'Hazelmere', 'Highmark', 'Hollowell', 'Ingleside',
  'Ivyridge', 'Juniper Hill', 'Kestrel', 'Kingsford', 'Lakemont', 'Lowmeadow', 'Linden Park', 'Longacre',
  'Maplestone', 'Mossgate', 'Meadowlark', 'Millbrook', 'Nettlecombe', 'Oakhollow', 'Oldfield', 'Orchard Bay',
  'Pembrook', 'Pinecrest', 'Quincy Row', 'Redfern', 'Ridgeway', 'Riverbend', 'Rosemont', 'Saltmarsh',
  'Sandpiper', 'Silverlake', 'Stonebridge', 'Summerfield', 'Sycamore', 'Tallgrass', 'Thornbury', 'Tidewater',
  'Underhill', 'Valemont', 'Wavecrest', 'Westbrook', 'Wheatland', 'Whitcombe', 'Wildrose', 'Willowmere',
  'Windrow', 'Wrexmoor', 'Yarrow'
]) with ordinality as w (word, i);

create table demoSeed.secondWords as
select
  (w.i - 1)::int as i,
  w.word
from unnest(array[
  'Logistics', 'Markets', 'Bakery', 'Restaurant Supply', 'Freight', 'Foods',
  'Laboratories', 'Pharmacy', 'Catering', 'Veterinary Clinics', 'Cold Storage', 'Hospitality'
]) with ordinality as w (word, i);

create table demoSeed.cities as
select
  (w.i - 1)::int as i,
  w.city,
  w.region,
  w.postalCode
from (
  values
    (1, 'Columbus', 'OH', '43215'),
    (2, 'Cincinnati', 'OH', '45202'),
    (3, 'Cleveland', 'OH', '44114'),
    (4, 'Indianapolis', 'IN', '46204'),
    (5, 'Louisville', 'KY', '40202'),
    (6, 'Pittsburgh', 'PA', '15222'),
    (7, 'Detroit', 'MI', '48226'),
    (8, 'Grand Rapids', 'MI', '49503'),
    (9, 'Nashville', 'TN', '37203'),
    (10, 'Chicago', 'IL', '60606'),
    (11, 'Milwaukee', 'WI', '53202'),
    (12, 'St. Louis', 'MO', '63101'),
    (13, 'Lexington', 'KY', '40507'),
    (14, 'Dayton', 'OH', '45402'),
    (15, 'Toledo', 'OH', '43604'),
    (16, 'Fort Wayne', 'IN', '46802'),
    (17, 'Akron', 'OH', '44308')
) as w (i, city, region, postalCode);

create table demoSeed.streets as
select
  (w.i - 1)::int as i,
  w.street
from unnest(array[
  'Commerce Drive', 'Industrial Parkway', 'Mill Street', 'Market Street', 'Canal Road',
  'Foundry Avenue', 'Depot Street', 'Warehouse Row', 'High Street', 'Front Street', 'Enterprise Way'
]) with ordinality as w (street, i);

create table demoSeed.companies as
select
  g.n,
  demoSeed.id('company:' || g.n) as id,
  f.word || ' ' || s.word as name,
  lower(regexp_replace(f.word || s.word, '[^A-Za-z]', '', 'g')) as slug,
  (100 + floor(demoSeed.r('company:number:' || g.n) * 8900)::int) || ' ' || st.street as addressLine1,
  c.city,
  c.region,
  c.postalCode,
  (g.n % 43 = 0) as archived
from generate_series(1, 300) as g (n)
join demoSeed.firstWords f on f.i = (g.n - 1) % 75
join demoSeed.secondWords s on s.i = (5 * ((g.n - 1) / 75) + 7 * ((g.n - 1) % 75)) % 12
join demoSeed.cities c on c.i = (g.n * 7) % 17
join demoSeed.streets st on st.i = (g.n * 3) % 11;

-- THE PEOPLE. Two at every company and a third at every third company: 700.

create table demoSeed.firstNames as
select
  (w.i - 1)::int as i,
  w.word
from unnest(array[
  'Abigail', 'Andre', 'Bianca', 'Caleb', 'Carmen', 'Darius', 'Elena', 'Felix', 'Gemma', 'Hector',
  'Irene', 'Jasper', 'Keisha', 'Leon', 'Marta', 'Nikhil', 'Olive', 'Pavel', 'Renee', 'Silas',
  'Tamsin', 'Uma', 'Victor', 'Wanda', 'Xavier', 'Yolanda', 'Zane', 'Astrid', 'Bruno', 'Celeste',
  'Dmitri', 'Esme', 'Farid', 'Greta', 'Hugo', 'Ilse', 'Jorge', 'Kira', 'Lorenzo', 'Mina',
  'Nadia', 'Otto', 'Paloma', 'Quentin', 'Rhea', 'Stefan', 'Thea'
]) with ordinality as w (word, i);

create table demoSeed.lastNames as
select
  (w.i - 1)::int as i,
  w.word
from unnest(array[
  'Abernathy', 'Bakshi', 'Castellan', 'Delacroix', 'Eastwood', 'Fontaine', 'Gallardo', 'Hargrove',
  'Ishikawa', 'Jankowski', 'Kowalczyk', 'Lachance', 'Mbeki', 'Novak', 'Okonjo', 'Pemberton',
  'Quintero', 'Rasmussen', 'Sandoval', 'Tremblay', 'Underwood', 'Vasquez', 'Wojcik', 'Yamada',
  'Zimmerman', 'Ashworth', 'Bergstrom', 'Calderon', 'Drummond', 'Espinoza', 'Fairbanks', 'Goldberg',
  'Hawthorne', 'Iverson', 'Jaramillo', 'Kensington', 'Lindgren', 'Montoya', 'Nakashima', 'Ostrowski',
  'Prescott', 'Ramanathan', 'Stavros', 'Thibodeaux', 'Valdez', 'Winterbourne', 'Yilmaz', 'Zielinski',
  'Achebe', 'Brannigan', 'Cordero', 'Dunmore', 'Eklund'
]) with ordinality as w (word, i);

create table demoSeed.people as
select
  c.n as companyN,
  j.j,
  demoSeed.id('person:' || c.n || ':' || j.j) as id,
  c.id as companyId,
  fn.word as firstName,
  fn.word || ' ' || ln.word as name,
  lower(fn.word) || '.' || lower(regexp_replace(ln.word, '[^A-Za-z]', '', 'g')) || '@' || c.slug || '.test' as email,
  '(' || (array['614', '513', '216', '317', '502', '412', '313'])[1 + (c.n % 7)] || ') 555-01'
    || lpad(((c.n * 3 + j.j * 7) % 100)::text, 2, '0') as phone,
  case j.j
    when 1 then (array['Operations Director', 'Owner', 'General Manager', 'VP of Operations', 'Chief Financial Officer'])[1 + (c.n % 5)]
    when 2 then (array['Office Manager', 'Purchasing Manager', 'IT Manager', 'Controller'])[1 + (c.n % 4)]
    else (array['Accounts Payable Lead', 'Executive Assistant', 'Project Coordinator'])[1 + (c.n % 3)]
  end as title
from demoSeed.companies c
cross join lateral generate_series(1, case when c.n % 3 = 0 then 3 else 2 end) as j (j)
join demoSeed.firstNames fn on fn.i = (c.n * 3 + j.j * 11) % 47
join demoSeed.lastNames ln on ln.i = (c.n * 5 + j.j * 17) % 53;

-- THE DEALS. 400 over twelve months: deals 1 to 100 were won, 101 to 250
-- were lost, and 251 to 400 are open. The three latest wins have no invoice
-- sent yet. Of the open deals, every 15th has gone quiet (nothing logged for
-- 16 days or more) and every 19th is past its close day.

create table demoSeed.stages as
select
  s.position,
  s.id
from crmDeals.stages s
join crmDeals.pipelines p on p.id = s.pipelineId
where
  p.position = (select min(first.position) from crmDeals.pipelines first)
  and s.position between 1 and 4;

create table demoSeed.deals as
with drawn as (
  select
    g.n,
    case
      when g.n <= 100 then 'won'
      when g.n <= 250 then 'lost'
      else 'open'
    end as final,
    demoSeed.r('deal:when:' || g.n) as xWhen,
    demoSeed.r('deal:length:' || g.n) as xLength,
    demoSeed.r('deal:stage:' || g.n) as xStage,
    demoSeed.r('deal:reason:' || g.n) as xReason,
    demoSeed.r('deal:note:' || g.n) as xNote,
    demoSeed.r('deal:expected:' || g.n) as xExpected,
    demoSeed.r('deal:idle:' || g.n) as xIdle,
    demoSeed.r('deal:owner:' || g.n) as xOwner,
    demoSeed.r('deal:amount:' || g.n) as xAmount,
    demoSeed.r('deal:source:' || g.n) as xSource
  from generate_series(1, 400) as g (n)
),
shaped as (
  select
    d.*,
    (d.final = 'open' and d.n % 15 = 0) as quiet,
    (d.final = 'open' and d.n % 19 = 0) as late,
    case
      when d.final = 'won' then 4
      when d.final = 'lost' then
        case
          when d.xStage < 0.30 then 1
          when d.xStage < 0.60 then 2
          when d.xStage < 0.85 then 3
          else 4
        end
      when d.n % 19 = 0 then 2 + floor(d.xStage * 3)::int
      when d.xStage < 0.35 then 1
      when d.xStage < 0.63 then 2
      when d.xStage < 0.85 then 3
      else 4
    end as reached
  from drawn d
),
closed as (
  select
    s.*,
    case
      when s.final = 'open' then null
      when s.n <= 3 then demoSeed.weekday(a.today - (s.n - 1))
      else demoSeed.weekday(a.today - 1 - floor(s.xWhen * 358)::int)
    end as closedOn,
    case
      when s.quiet then 16 + floor(s.xIdle * 25)::int
      else floor(s.xIdle * 10)::int
    end as idleWanted
  from shaped s
  cross join demoSeed.anchors a
),
created as (
  select
    c.*,
    case
      when c.final <> 'open' then demoSeed.weekday(c.closedOn - (14 + floor(c.xLength * 75)::int))
      when c.quiet then demoSeed.weekday(a.today - (c.idleWanted + 20 + floor(c.xLength * 40)::int))
      else demoSeed.weekday(a.today - (5 + floor(c.xLength * 100)::int))
    end as createdOn
  from closed c
  cross join demoSeed.anchors a
),
placed as (
  select
    c.*,
    least(c.idleWanted, (a.today - c.createdOn) - 1) as idleDays,
    ((c.n * 131) % 300) + 1 as companyN,
    case
      when c.final = 'open' and c.n % 48 = 0 then 3
      when c.xOwner < 0.22 then 3
      when c.xOwner < 0.44 then 4
      when c.xOwner < 0.66 then 5
      when c.xOwner < 0.88 then 6
      when c.xOwner < 0.96 then 2
      else 1
    end as ownerN,
    case
      when c.final <> 'open' then demoSeed.weekday(c.closedOn + floor(c.xExpected * 26)::int - 10)
      when c.late then a.today - (2 + floor(c.xExpected * 12)::int)
      when c.reached = 4 then demoSeed.weekday(a.today + 1 + floor(c.xExpected * 16)::int)
      when c.reached = 3 then demoSeed.weekday(a.today + 4 + floor(c.xExpected * 36)::int)
      when c.reached = 2 then demoSeed.weekday(a.today + 20 + floor(c.xExpected * 60)::int)
      when c.xExpected < 0.15 then null
      else demoSeed.weekday(a.today + 30 + floor(c.xExpected * 80)::int)
    end as expectedOn
  from created c
  cross join demoSeed.anchors a
)
select
  p.n,
  demoSeed.id('deal:' || p.n) as id,
  p.final,
  p.reached,
  p.quiet,
  p.late,
  p.createdOn,
  p.closedOn,
  p.expectedOn,
  p.idleDays,
  demoSeed.weekday(a.today - p.idleDays) as lastOn,
  p.companyN,
  company.id as companyId,
  company.name as companyName,
  person.id as contactId,
  person.firstName as contactFirstName,
  p.ownerN,
  owner.id as ownerId,
  company.name || ' ' || (array[
    'Walk-In Cooler', 'Walk-In Freezer', 'Display Cases', 'Kitchen Refrigeration', 'Service Agreement', 'Cold Room Expansion',
    'Second Location', 'Monitoring Upgrade', 'Freezer Replacement', 'Prep Line Refit', 'Rack System', 'Maintenance Plan'
  ])[1 + floor(demoSeed.r('deal:offering:' || p.n) * 12)::int] as name,
  (round((2500 + power(p.xAmount, 3) * 118000) / 500.0) * 50000)::bigint as amountCents,
  (array['website', 'website', 'referral', 'referral', 'outbound', 'outbound', 'event', 'partner', 'advertising', 'other'])
    [1 + floor(p.xSource * 10)::int] as source,
  1 + floor(p.xReason * 5)::int as lossPosition,
  case
    when p.final = 'lost' and p.xNote < 0.4 then (array[
      'They chose the lower quote and may come back at renewal.',
      'Budget was cut for this year. Asked us to call again in the spring.',
      'Went quiet after the proposal. Three calls and two emails with no answer.',
      'They are repairing the old unit for another year.',
      'The decision moved to a new director who brought their own vendor.'
    ])[1 + floor(p.xNote * 12.5)::int]
  end as lossNote,
  demoSeed.clock(p.createdOn, 'deal:created:' || p.n) as createdAt,
  case
    when p.final <> 'open' then greatest(
      demoSeed.clock(p.closedOn, 'deal:closed:' || p.n),
      demoSeed.clock(p.createdOn, 'deal:created:' || p.n) + interval '1 day'
    )
  end as closedAt
from placed p
cross join demoSeed.anchors a
join demoSeed.companies company on company.n = p.companyN
join demoSeed.people person on person.companyN = p.companyN and person.j = 1 + (p.n % 2)
join demoSeed.users owner on owner.n = p.ownerN;

-- The last thing logged on a deal: the day it closed, or for an open deal
-- today less the days it has been idle. The stages of an open deal are
-- entered in the first seven tenths of its life so far.
alter table demoSeed.deals add column lastAt timestamptz;
alter table demoSeed.deals add column endAt timestamptz;

update demoSeed.deals d
set
  lastAt = case
    when d.final <> 'open' then d.closedAt - interval '2 hours'
    else greatest(demoSeed.clock(d.lastOn, 'deal:last:' || d.n), d.createdAt + interval '3 hours')
  end,
  endAt = case
    when d.final <> 'open' then d.closedAt
    else d.createdAt + (a.nowAt - d.createdAt) * 0.7
  end
from demoSeed.anchors a;

insert into workClients.clients (
  id,
  createdAt,
  updatedAt,
  name,
  billingEmail,
  addressLine1,
  city,
  region,
  postalCode,
  country,
  defaultRateCents,
  paymentTermsDays,
  status,
  lifecycle,
  ownerUserId
)
select
  c.id,
  first.stamp,
  first.stamp,
  c.name,
  'ap@' || c.slug || '.test',
  c.addressLine1,
  c.city,
  c.region,
  c.postalCode,
  'US',
  0,
  30,
  case when c.archived then 'archived' else 'active' end,
  case
    when deals.won then 'customer'
    when c.archived then 'former'
    when deals.worked then 'prospect'
    when deals.waiting then 'lead'
    else 'prospect'
  end,
  deals.ownerId
from demoSeed.companies c
cross join demoSeed.anchors a
cross join lateral (
  -- A company with a won deal is a customer. Otherwise an open deal past
  -- the first stage makes it a prospect, an open deal in the first stage a
  -- lead, and a company with only lost deals stays a prospect. An archived
  -- company that bought nothing in these twelve months is a former
  -- customer. Its owner is the owner of its latest deal.
  select
    coalesce(bool_or(d.final = 'won'), false) as won,
    coalesce(bool_or(d.final = 'open' and d.reached >= 2), false) as worked,
    coalesce(bool_or(d.final = 'open'), false) as waiting,
    (array_agg(d.ownerId order by d.createdAt desc))[1] as ownerId
  from demoSeed.deals d
  where d.companyN = c.n
) deals
cross join lateral (
  select least(
    demoSeed.clock(a.today - 30 - floor(demoSeed.r('company:created:' || c.n) * 400)::int, 'company:clock:' || c.n),
    coalesce((select min(d.createdAt) from demoSeed.deals d where d.companyN = c.n), a.nowAt) - interval '2 days'
  ) as stamp
) first;

insert into workClients.contacts (
  id,
  createdAt,
  updatedAt,
  clientId,
  name,
  title,
  email,
  phone,
  isPrimary
)
select
  p.id,
  c.createdAt + make_interval(mins => p.j * 4),
  c.createdAt + make_interval(mins => p.j * 4),
  p.companyId,
  p.name,
  p.title,
  p.email,
  p.phone,
  p.j = 1
from demoSeed.people p
join workClients.clients c on c.id = p.companyId;

insert into crmDeals.deals (
  id,
  createdAt,
  updatedAt,
  name,
  amountCents,
  expectedCloseOn,
  status,
  stageId,
  boardRank,
  ownerUserId,
  companyId,
  contactId,
  source,
  lossReasonId,
  lossNote,
  closedOn
)
select
  d.id,
  d.createdAt,
  coalesce(d.closedAt, d.endAt),
  d.name,
  d.amountCents,
  d.expectedOn,
  d.final,
  s.id,
  d.n,
  d.ownerId,
  d.companyId,
  d.contactId,
  d.source,
  reason.id,
  d.lossNote,
  d.closedOn
from demoSeed.deals d
join demoSeed.stages s on s.position = d.reached
left join crmDeals.lossReasons reason on d.final = 'lost' and reason.position = d.lossPosition;

-- When a deal entered each stage it reached: the first when it was created,
-- and each later one at a time of a working day between then and the end,
-- in order and at least half an hour apart.
create table demoSeed.steps as
with drawn as (
  select
    d.n,
    d.reached,
    d.createdAt,
    d.endAt,
    k.k,
    demoSeed.clock(
      demoSeed.weekday((d.createdAt + (d.endAt - d.createdAt) * ((k.k - 1)::float8 / (d.reached + 1)))::date),
      'deal:step:' || d.n || ':' || k.k
    ) as drawnAt
  from demoSeed.deals d
  cross join lateral generate_series(2, d.reached) as k (k)
),
sorted as (
  select
    w.n,
    w.drawnAt,
    (row_number() over (partition by w.n order by w.drawnAt, w.k))::int + 1 as place
  from drawn w
)
select
  w.n,
  w.k,
  least(
    greatest(s.drawnAt, w.createdAt + make_interval(mins => 30 * (w.k - 1))),
    w.endAt - make_interval(mins => 30 * (w.reached - w.k + 1))
  ) as stamp
from drawn w
join sorted s on s.n = w.n and s.place = w.k
union all
select
  d.n,
  1,
  d.createdAt
from demoSeed.deals d;

-- A deal's history: created in the first stage, then one row for each stage
-- it entered, then the row that closed it.
insert into crmDeals.dealChanges (
  dealId,
  createdAt,
  updatedAt,
  changedAt,
  changedByUserId,
  fromStageId,
  fromStatus,
  toStageId,
  toStatus
)
select
  d.id,
  step.stamp,
  step.stamp,
  step.stamp,
  d.ownerId,
  before.id,
  case when k.k = 1 then null else 'open' end,
  s.id,
  'open'
from demoSeed.deals d
cross join lateral generate_series(1, d.reached) as k (k)
join demoSeed.steps step on step.n = d.n and step.k = k.k
join demoSeed.stages s on s.position = k.k
left join demoSeed.stages before on before.position = k.k - 1;

insert into crmDeals.dealChanges (
  dealId,
  createdAt,
  updatedAt,
  changedAt,
  changedByUserId,
  fromStageId,
  fromStatus,
  toStageId,
  toStatus
)
select
  d.id,
  d.closedAt,
  d.closedAt,
  d.closedAt,
  d.ownerId,
  s.id,
  'open',
  s.id,
  d.final
from demoSeed.deals d
join demoSeed.stages s on s.position = d.reached
where d.final <> 'open';

-- UPDATES. The line the app writes on a deal's timeline when its stage or
-- status changes (app/shared/sales/updates.ts), for every past change: one
-- for each stage a deal entered after the first, and one for the win or the
-- loss. An update is about the deal alone.
create table demoSeed.updates as
select
  demoSeed.id('update:' || d.n || ':' || row_number() over (
    partition by d.n
    order by c.changedAt, (c.toStatus <> 'open')
  )) as id,
  d.id as dealId,
  c.changedAt,
  d.ownerId,
  case
    when c.toStatus = 'won' then 'Marked won'
    when c.toStatus = 'lost' then 'Marked lost'
    else 'Moved to ' || s.name
  end || ' by ' || u.name as subject
from crmDeals.dealChanges c
join demoSeed.deals d on d.id = c.dealId
join crmDeals.stages s on s.id = c.toStageId
join demoSeed.users u on u.id = d.ownerId
where c.fromStatus is not null;

insert into crmActivities.activities (
  id,
  createdAt,
  updatedAt,
  kind,
  occurredAt,
  loggedByUserId,
  doneByUserId,
  subject
)
select
  v.id,
  v.changedAt,
  v.changedAt,
  'system',
  v.changedAt,
  v.ownerId,
  v.ownerId,
  v.subject
from demoSeed.updates v;

insert into crmActivities.activitySubjects (
  activityId,
  createdAt,
  updatedAt,
  subjectKind,
  subjectId
)
select
  v.id,
  v.changedAt,
  v.changedAt,
  'deal',
  v.dealId
from demoSeed.updates v;

-- WHAT THE TEAM LOGGED. Four to twelve entries on every deal, from the day
-- it was created to the last day something happened on it. Every entry is
-- also on the timeline of the deal's company, and half are on the contact's.

create table demoSeed.outcomes as
select
  o.kind::text as kind,
  row_number() over (partition by o.kind order by o.position)::int as place,
  count(*) over (partition by o.kind)::int as total,
  o.id
from crmActivities.outcomes o
where o.archivedAt is null;

create table demoSeed.activities as
select
  demoSeed.id('activity:' || d.n || ':' || k.k) as id,
  d.n as dealN,
  d.id as dealId,
  d.companyId,
  d.contactId,
  d.contactFirstName,
  d.ownerId,
  (array['call', 'call', 'call', 'email', 'email', 'email', 'meeting', 'note', 'note'])
    [1 + floor(demoSeed.r('activity:kind:' || d.n || ':' || k.k) * 9)::int] as kind,
  case
    when k.k = c.total then d.lastAt
    else least(
      demoSeed.clock(
        demoSeed.weekday((d.createdAt + (d.lastAt - d.createdAt) * ((k.k - 0.5) / c.total))::date),
        'activity:clock:' || d.n || ':' || k.k
      ),
      d.lastAt - make_interval(mins => (c.total - k.k) * 7)
    )
  end as happenedAt,
  demoSeed.r('activity:subject:' || d.n || ':' || k.k) as xSubject,
  demoSeed.r('activity:body:' || d.n || ':' || k.k) as xBody,
  demoSeed.r('activity:outcome:' || d.n || ':' || k.k) as xOutcome,
  demoSeed.r('activity:length:' || d.n || ':' || k.k) as xLength,
  demoSeed.r('activity:person:' || d.n || ':' || k.k) as xPerson
from demoSeed.deals d
cross join lateral (
  select 4 + floor(demoSeed.r('activity:count:' || d.n) * 9)::int as total
) c
cross join lateral generate_series(1, c.total) as k (k);

-- A note on every second company that is about the company and no deal.
insert into demoSeed.activities
select
  demoSeed.id('activity:company:' || c.n),
  null,
  null,
  c.id,
  p.id,
  p.firstName,
  u.id,
  'note',
  demoSeed.clock(
    demoSeed.weekday(a.today - 2 - floor(demoSeed.r('note:when:' || c.n) * 200)::int),
    'note:clock:' || c.n
  ),
  demoSeed.r('note:subject:' || c.n),
  demoSeed.r('note:body:' || c.n),
  0,
  0,
  demoSeed.r('note:person:' || c.n)
from demoSeed.companies c
cross join demoSeed.anchors a
join demoSeed.people p on p.companyN = c.n and p.j = 1
join demoSeed.users u on u.n = 3 + (c.n % 4)
where c.n % 2 = 0;

-- What each entry says. The subject and the notes of an entry are one row
-- here, so a voicemail never has the notes of a pricing call. %s is the
-- contact's first name.
create table demoSeed.scripts as
select
  s.kind,
  (row_number() over (partition by s.kind order by s.place) - 1)::int as i,
  count(*) over (partition by s.kind)::int as total,
  s.subject,
  s.body
from (
  values
    ('call', 1, 'Intro call', 'First call with %s. They run three kitchens and want the new walk-in running before the busy season.'),
    ('call', 2, 'Discovery call', '%s walked me through what they have today: two reach-in units from the last owner and a walk-in that ices up every week.'),
    ('call', 3, 'Pricing call', 'Went through the quote line by line. The equipment price is fine. They want the installation billed in two parts.'),
    ('call', 4, 'Follow-up call', 'Short call. %s is waiting on sign-off from finance and expects an answer next week.'),
    ('call', 5, 'Call about the proposal', '%s had three questions on the proposal: the lead time on the condensing unit, who pulls the permit, and the warranty. Answered all three.'),
    ('call', 6, 'Check-in call', 'They are comparing us with one other installer. Response time on service calls matters most to them.'),
    ('call', 7, 'Call with procurement', 'Procurement needs our insurance certificate and a signed vendor form before they can raise a purchase order.'),
    ('call', 8, 'Left a voicemail', 'No answer. Left a message with a time to call back tomorrow morning.'),
    ('email', 1, 'Sent the proposal', 'Sent the proposal with two options: one site now and the rest in the spring, or all sites at once at a lower price per site.'),
    ('email', 2, 'Sent pricing', 'Sent the quote for the equipment and the installation, with the service agreement as a separate line.'),
    ('email', 3, 'Sent the equipment specifications', 'Sent the spec sheets and the electrical load of each unit. Their electrician needs them before the survey.'),
    ('email', 4, 'Sent a recap of the call', 'Recap: what we heard, what we will send, and the date of the next call. %s replied the same day.'),
    ('email', 5, 'Asked for the signed order form', 'Sent the order form and the terms. Asked for a signature by the end of the month.'),
    ('email', 6, 'Answered questions about installation', '%s asked how long the kitchen is down during the installation. Sent the schedule: two days, with a rental unit on site.'),
    ('email', 7, 'Followed up on the quote', 'Checked in after a week of silence. No reply yet.'),
    ('email', 8, 'Sent the reference list', 'Shared three customers in the same industry who agreed to take a call.'),
    ('meeting', 1, 'Site survey', 'Measured the room and checked the electrical panel and the floor drain. The condensing unit will have to go on the roof.'),
    ('meeting', 2, 'Visit to the second site', 'Walked the floor with %s. The second site has the older equipment and will need an extra day.'),
    ('meeting', 3, 'Contract review', 'Legal and finance joined. Two changes to the terms, both small. They will send a marked-up copy.'),
    ('meeting', 4, 'Installation planning', 'Agreed the plan: the delivery day, when the old unit comes out, and who signs the first temperature log.'),
    ('meeting', 5, 'Showroom visit', 'Showed %s the display cases running. They liked the glass door units and asked for a quote on six.'),
    ('meeting', 6, 'Walkthrough with the kitchen manager', 'Listed what has to stay cold during the installation and what can move. Three items cannot leave the building.'),
    ('note', 1, 'Budget approved for next quarter', '%s told me the budget for this is in next quarter. Worth a call in the first week.'),
    ('note', 2, 'Decision maker changed', 'A new operations director started this month and wants to review every open purchase.'),
    ('note', 3, 'A competitor is also quoting', 'They mentioned a second quote. Ours is higher. They said service is why they are still talking to us.'),
    ('note', 4, 'Needs a reference customer', 'They asked to speak with a customer of similar size before going further.'),
    ('note', 5, 'Legal wants a change to the terms', 'Their counsel wants the liability cap raised. Sent it to our side for review.'),
    ('note', 6, 'Champion is out for two weeks', '%s is away until the middle of the month. Their office manager covers in the meantime.'),
    ('note', 7, 'Account review', 'They close their books in the last week of the month, so avoid calling then.'),
    ('note', 8, 'Renewal date confirmed', '%s confirmed the renewal date and that nothing changes on their side this year.')
) as s (kind, place, subject, body);

-- A call that reached nobody is short and has the outcome "Left voicemail".
-- Most other calls have the first call outcome and most meetings the first
-- meeting outcome, which the package's migration names Connected and Held.
insert into crmActivities.activities (
  id,
  createdAt,
  updatedAt,
  kind,
  occurredAt,
  loggedByUserId,
  doneByUserId,
  subject,
  body,
  durationMinutes,
  outcomeId
)
select
  v.id,
  v.happenedAt,
  v.happenedAt,
  v.kind,
  v.happenedAt,
  v.ownerId,
  v.ownerId,
  s.subject,
  case
    when v.xBody < 0.2 and s.subject <> 'Left a voicemail' then null
    else replace(s.body, '%s', v.contactFirstName)
  end,
  case
    when s.subject = 'Left a voicemail' then 1
    when v.kind = 'call' then 6 + floor(v.xLength * 38)::int
    when v.kind = 'meeting' then (array[30, 45, 60, 90])[1 + floor(v.xLength * 4)::int]
  end,
  o.id
from demoSeed.activities v
join demoSeed.scripts s on s.kind = v.kind and s.i = floor(v.xSubject * s.total)::int
left join demoSeed.outcomes o
  on o.kind = v.kind
  and o.place = case
    when s.subject = 'Left a voicemail' then 2
    when v.xOutcome < 0.85 then 1
  end;

insert into crmActivities.activitySubjects (
  activityId,
  createdAt,
  updatedAt,
  subjectKind,
  subjectId
)
select
  v.id,
  v.happenedAt,
  v.happenedAt,
  about.kind,
  about.id
from demoSeed.activities v
cross join lateral (
  values
    ('deal', v.dealId, true),
    ('company', v.companyId, true),
    ('person', v.contactId, v.xPerson < 0.5)
) as about (kind, id, wanted)
where about.id is not null and about.wanted;

-- TASKS. An open task for every open deal past the first stage, and a second
-- for every fifth, about the deal, filed under the deal's company and
-- assigned to its owner: about one in twelve is overdue, about one in eight
-- is due today, and the rest are due in the next three weeks.
-- Every won deal has the task that sent its contract, done. Every sixth
-- company has an open task about the company itself.

insert into workTasks.tasks (
  id,
  createdAt,
  updatedAt,
  clientId,
  subjectKind,
  subjectId,
  title,
  notes,
  status,
  assigneeUserId,
  dueOn,
  billable,
  completedAt
)
select
  demoSeed.id('task:' || d.n || ':' || k.k),
  made.stamp,
  made.stamp,
  d.companyId,
  'deal',
  d.id,
  replace((array[
    'Send the revised quote to %s',
    'Call %s about the site survey',
    'Book the site survey with %s',
    'Confirm the installation dates with %s',
    'Send the order form to %s',
    'Follow up with %s on procurement',
    'Prepare pricing options for %s',
    'Send the installation schedule to %s'
  ])[1 + ((d.n + k.k * 3) % 8)], '%s', d.contactFirstName),
  'Deal: ' || d.name,
  case when draw.x < 0.2 then 'doing' else 'todo' end,
  d.ownerId,
  case
    when draw.due < 0.08 then a.today - (1 + floor(draw.x * 6)::int)
    when draw.due < 0.20 then a.today
    else demoSeed.weekday(a.today + 1 + floor(draw.x * 20)::int)
  end,
  false,
  null
from demoSeed.deals d
cross join demoSeed.anchors a
cross join lateral generate_series(1, case when d.n % 5 = 0 then 2 else 1 end) as k (k)
cross join lateral (
  select
    demoSeed.r('task:due:' || d.n || ':' || k.k) as due,
    demoSeed.r('task:x:' || d.n || ':' || k.k) as x
) draw
cross join lateral (
  select least(d.lastAt, a.nowAt - interval '1 hour') as stamp
) made
where d.final = 'open' and d.reached >= 2;

insert into workTasks.tasks (
  id,
  createdAt,
  updatedAt,
  clientId,
  subjectKind,
  subjectId,
  title,
  notes,
  status,
  assigneeUserId,
  dueOn,
  billable,
  completedAt
)
select
  demoSeed.id('task:won:' || d.n),
  d.closedAt - interval '4 days',
  d.closedAt - interval '1 day',
  d.companyId,
  'deal',
  d.id,
  'Send the contract to ' || d.contactFirstName,
  'Deal: ' || d.name,
  'done',
  d.ownerId,
  d.closedOn,
  false,
  d.closedAt - interval '1 day'
from demoSeed.deals d
where d.final = 'won';

insert into workTasks.tasks (
  id,
  createdAt,
  updatedAt,
  clientId,
  subjectKind,
  subjectId,
  title,
  status,
  assigneeUserId,
  dueOn,
  billable
)
select
  demoSeed.id('task:company:' || c.n),
  a.nowAt - make_interval(days => 2 + (c.n % 9)),
  a.nowAt - make_interval(days => 2 + (c.n % 9)),
  c.id,
  'company',
  c.id,
  replace((array[
    'Ask %s who signs purchase orders',
    'Send %s the new price list',
    'Confirm the billing address with %s',
    'Book a yearly review with %s'
  ])[1 + ((c.n / 6) % 4)], '%s', p.firstName),
  'todo',
  company.ownerUserId,
  demoSeed.weekday(a.today + 1 + floor(demoSeed.r('task:company:due:' || c.n) * 20)::int),
  false
from demoSeed.companies c
cross join demoSeed.anchors a
join demoSeed.people p on p.companyN = c.n and p.j = 1
join workClients.clients company on company.id = c.id
where c.n % 6 = 0 and not c.archived;

-- CONVERSATIONS. Every fourth open deal has one, between its owner, the
-- sales manager and a teammate, and so do three companies. Each took place
-- on one working day of the last week. Messages are
-- written first and followers after, so each follower's unread count is
-- set to the messages written after they last read.

create table demoSeed.chats as
select
  d.n as chatN,
  'deal' as subjectKind,
  d.id as subjectId,
  d.ownerN,
  3 + floor(demoSeed.r('chat:count:' || d.n) * 6)::int as total,
  (d.n % 48 = 0 or d.n % 60 = 0) as hasMention,
  floor(demoSeed.r('chat:day:' || d.n) * case when d.ownerN = 3 then 2 else 6 end)::int as daysBack,
  960 + floor(demoSeed.r('chat:start:' || d.n) * 180)::int as startMinutes,
  4 + floor(demoSeed.r('chat:gap:' || d.n) * 36)::int as gapMinutes
from demoSeed.deals d
where d.final = 'open' and d.n % 4 = 0
union all
select
  1000 + d.n,
  'company',
  d.companyId,
  d.ownerN,
  4,
  false,
  1 + floor(demoSeed.r('chat:day:company:' || d.n) * 6)::int,
  1000,
  25
from demoSeed.deals d
where d.final = 'open' and d.n % 50 = 1;

-- The three people of a conversation: its record's owner, the sales manager
-- (the owner of the company when the manager is the record's owner), and
-- one more rep.
create table demoSeed.chatPeople as
select
  c.chatN,
  c.ownerN as firstN,
  case when c.ownerN = 2 then 1 else 2 end as secondN,
  case when 3 + (c.chatN % 4) = c.ownerN then 3 + ((c.chatN + 1) % 4) else 3 + (c.chatN % 4) end as thirdN
from demoSeed.chats c;

create table demoSeed.messages as
select
  demoSeed.id('message:' || c.chatN || ':' || m.m) as id,
  c.chatN,
  c.subjectKind,
  c.subjectId,
  m.m,
  c.total,
  author.n as authorN,
  (c.hasMention and m.m = c.total) as mentionsOwner,
  least(
    (demoSeed.weekday(a.today - c.daysBack) + make_interval(mins => c.startMinutes + (m.m - 1) * c.gapMinutes))::timestamptz,
    a.nowAt - make_interval(mins => 5 + (c.total - m.m) * 3)
  ) as writtenAt
from demoSeed.chats c
cross join demoSeed.anchors a
join demoSeed.chatPeople p on p.chatN = c.chatN
cross join lateral generate_series(1, c.total) as m (m)
cross join lateral (
  select case
    when c.hasMention and m.m = c.total then p.secondN
    when m.m % 3 = 0 then p.thirdN
    when m.m % 2 = 1 then p.secondN
    else p.firstN
  end as n
) author;

insert into workChat.messages (
  id,
  createdAt,
  updatedAt,
  subjectKind,
  subjectId,
  userId,
  body
)
select
  m.id,
  m.writtenAt,
  m.writtenAt,
  m.subjectKind,
  m.subjectId,
  author.id,
  case
    when m.mentionsOwner then '<@' || owner.id || '> ' || (array[
      'can you add me to the pricing call on Thursday? I want to hear their objections before we change the quote.',
      'please send me the latest quote before I approve the discount.',
      'good work on the survey. Can you get the order form out before Friday?',
      'their owner called me directly. Can we talk before you reply to them?',
      'I can approve the extended warranty. Put it in the quote as its own line.'
    ])[1 + floor(demoSeed.r('chat:mention:' || m.chatN) * 5)::int]
    when m.m % 3 = 0 then (array[
      'I can join the next call if it helps. I worked with a company like this last year.',
      'Do we have a reference customer in their industry?',
      'Their kitchen manager asked me the same questions at the trade show. Happy to share my notes.',
      'I have a contact in their purchasing team. Want an introduction?'
    ])[1 + ((m.chatN + m.m) % 4)]
    when m.m % 2 = 1 then (array[
      'Where are we on pricing for this one?',
      'Who signs on their side?',
      'Is the close day still realistic?',
      'Discount is approved up to 10%. Anything more comes to me.',
      'What is the next step, and who owns it?',
      'Good. Keep me posted.'
    ])[1 + ((m.chatN + m.m) % 6)]
    else (array[
      'They asked for a three year service agreement. I sent the updated quote this morning.',
      'Their CFO signs. The meeting is set for Thursday.',
      'Their electrician wants the load sheet before they sign. Sending it today.',
      'I moved the close day out two weeks. Budget sign-off is on the 15th.',
      'Legal sent back two changes to the terms. Both look fine to me.',
      'Sent the order form. Waiting on a signature.',
      'They want to start with two sites and add the rest after the first quarter.'
    ])[1 + ((m.chatN + m.m) % 7)]
  end
from demoSeed.messages m
join demoSeed.chatPeople p on p.chatN = m.chatN
join demoSeed.users author on author.n = m.authorN
join demoSeed.users owner on owner.n = p.firstN;

insert into workChat.mentions (
  messageId,
  createdAt,
  updatedAt,
  userId
)
select
  m.id,
  m.writtenAt,
  m.writtenAt,
  owner.id
from demoSeed.messages m
join demoSeed.chatPeople p on p.chatN = m.chatN
join demoSeed.users owner on owner.n = p.firstN
where m.mentionsOwner;

-- How far each person has read. Imogen, the demo rep, has not read the last
-- two messages of every third conversation of hers, a person who was mentioned has not read
-- the mention, the manager has not read the last message of every second
-- conversation, and everyone else has read everything. A person has always
-- read up to the last message they wrote themselves.
create table demoSeed.readers as
select
  c.chatN,
  c.subjectKind,
  c.subjectId,
  who.n as userN,
  greatest(
    case
      when who.n = p.firstN and who.n = 3 and c.chatN % 3 = 0 then greatest(c.total - 2, 0)
      when who.n = p.firstN and c.hasMention then c.total - 1
      when who.n = p.secondN and c.chatN % 8 = 0 then c.total - 1
      else c.total
    end,
    coalesce(
      (
        select max(own.m)
        from demoSeed.messages own
        where own.chatN = c.chatN and own.authorN = who.n
      ),
      0
    )
  ) as readThrough
from demoSeed.chats c
join demoSeed.chatPeople p on p.chatN = c.chatN
cross join lateral (
  values (p.firstN), (p.secondN), (p.thirdN)
) as who (n)
where
  who.n = p.firstN
  or exists (
    select 1
    from demoSeed.messages m
    where m.chatN = c.chatN and m.authorN = who.n
  );

insert into workChat.followers (
  userId,
  createdAt,
  updatedAt,
  subjectKind,
  subjectId,
  lastReadAt,
  unread,
  unreadMentions
)
select
  u.id,
  first.writtenAt,
  seen.stamp,
  r.subjectKind,
  r.subjectId,
  seen.stamp,
  (
    select count(*)
    from demoSeed.messages m
    where m.chatN = r.chatN and m.m > r.readThrough and m.authorN <> r.userN
  ),
  (
    select count(*)
    from demoSeed.messages m
    join demoSeed.chatPeople p on p.chatN = m.chatN
    where
      m.chatN = r.chatN
      and m.m > r.readThrough
      and m.mentionsOwner
      and p.firstN = r.userN
      and m.authorN <> r.userN
  )
from demoSeed.readers r
join demoSeed.users u on u.n = r.userN
join demoSeed.messages first on first.chatN = r.chatN and first.m = 1
cross join lateral (
  select coalesce(
    (
      select m.writtenAt + interval '1 minute'
      from demoSeed.messages m
      where m.chatN = r.chatN and m.m = r.readThrough
    ),
    first.writtenAt - interval '1 minute'
  ) as stamp
) seen;

-- INVOICES. Every won deal has one, for the deal's amount, with the deal as
-- the source of its one line. The three latest wins are drafts. The others
-- were sent one to three days after the win: most are paid, a few are half
-- paid, a few of the last hundred days were never paid and are now overdue,
-- and the latest are not due yet. Two older deals were invoiced twice: the
-- first invoice was made void and a second one sent.

create table demoSeed.invoices as
with won as (
  select
    d.*,
    demoSeed.weekday(d.closedOn + 1 + floor(demoSeed.r('invoice:issue:' || d.n) * 3)::int) as issueDay,
    demoSeed.r('invoice:pay:' || d.n) as xPay,
    demoSeed.r('invoice:paid:' || d.n) as xPaid,
    row_number() over (
      partition by (d.closedOn < a.today - 25)
      order by d.n
    ) as olderPlace,
    (d.closedOn < a.today - 25) as older
  from demoSeed.deals d
  cross join demoSeed.anchors a
  where d.final = 'won'
),
listed as (
  -- The invoice of each won deal. For the two deals invoiced twice it is
  -- the second invoice, sent four days after the first.
  select
    w.n as dealN,
    'kept' as kind,
    case
      when w.n <= 3 or w.issueDay > a.today then null
      when w.older and w.olderPlace <= 2 then w.issueDay + 4
      else w.issueDay
    end as issuedOn,
    null::date as voidedOn,
    w.xPay,
    w.xPaid
  from won w
  cross join demoSeed.anchors a
  union all
  select
    w.n,
    'void',
    w.issueDay,
    w.issueDay + 3,
    1,
    1
  from won w
  where w.older and w.olderPlace <= 2
)
select
  demoSeed.id('invoice:' || l.dealN || ':' || l.kind) as id,
  row_number() over (order by coalesce(l.issuedOn, a.today + 1), l.dealN, l.kind)::bigint as number,
  l.dealN,
  l.kind,
  l.issuedOn,
  l.voidedOn,
  d.amountCents,
  d.companyId,
  d.companyName,
  d.id as dealId,
  d.name as dealName,
  d.closedAt,
  case
    when l.issuedOn is null or l.kind = 'void' then 'none'
    when l.xPay < 0.14 and l.issuedOn >= a.today - 100 then 'none'
    when l.xPay >= 0.14 and l.xPay < 0.22 and l.issuedOn + 10 + floor(l.xPaid * 10)::int <= a.today then 'half'
    when l.xPay >= 0.14 and l.xPay < 0.22 then 'none'
    when l.issuedOn + 6 + floor(l.xPaid * 34)::int <= a.today then 'full'
    else 'none'
  end as paid,
  case
    when l.issuedOn is null then null
    when l.xPay >= 0.14 and l.xPay < 0.22 then l.issuedOn + 10 + floor(l.xPaid * 10)::int
    else l.issuedOn + 6 + floor(l.xPaid * 34)::int
  end as paidOn,
  (array['bankTransfer', 'bankTransfer', 'bankTransfer', 'check', 'card'])[1 + floor(l.xPaid * 5)::int] as method
from listed l
cross join demoSeed.anchors a
join demoSeed.deals d on d.n = l.dealN;

-- An invoice is written as a draft with its line, and then sent.
insert into accountingInvoices.invoices (
  id,
  createdAt,
  updatedAt,
  number,
  clientId,
  billToName,
  billToEmail,
  billToLine1,
  billToCity,
  billToRegion,
  billToPostalCode,
  billToCountry,
  currency
)
select
  i.id,
  i.closedAt,
  i.closedAt,
  i.number,
  i.companyId,
  c.name,
  'ap@' || c.slug || '.test',
  c.addressLine1,
  c.city,
  c.region,
  c.postalCode,
  'US',
  'USD'
from demoSeed.invoices i
join demoSeed.companies c on c.id = i.companyId
order by i.number;

select setval('accountingInvoices.invoiceNumbers'::regclass, (select max(i.number) from demoSeed.invoices i));

insert into accountingInvoices.lines (
  invoiceId,
  createdAt,
  updatedAt,
  position,
  description,
  quantity,
  unitPriceCents,
  source,
  sourceId
)
select
  i.id,
  i.closedAt,
  i.closedAt,
  1,
  i.dealName,
  1,
  i.amountCents,
  'deal',
  i.dealId::text
from demoSeed.invoices i;

update accountingInvoices.invoices invoice
set
  status = 'sent',
  issuedOn = i.issuedOn,
  dueOn = i.issuedOn + 30,
  sentAt = demoSeed.clock(i.issuedOn, 'invoice:sent:' || i.number)
from demoSeed.invoices i
where i.id = invoice.id and i.issuedOn is not null;

update accountingInvoices.invoices invoice
set
  status = 'void',
  voidedAt = demoSeed.clock(i.voidedOn, 'invoice:void:' || i.number) + interval '1 hour'
from demoSeed.invoices i
where i.id = invoice.id and i.kind = 'void';

create table demoSeed.payments as
select
  demoSeed.id('payment:' || i.number) as id,
  i.id as invoiceId,
  i.number,
  i.companyName,
  i.paidOn,
  case when i.paid = 'half' then (i.amountCents / 2)::bigint else i.amountCents end as amountCents,
  i.method
from demoSeed.invoices i
where i.paid <> 'none';

insert into accountingInvoices.payments (
  id,
  createdAt,
  updatedAt,
  invoiceId,
  paidOn,
  amountCents,
  method
)
select
  p.id,
  demoSeed.clock(p.paidOn, 'payment:clock:' || p.number),
  demoSeed.clock(p.paidOn, 'payment:clock:' || p.number),
  p.invoiceId,
  p.paidOn,
  p.amountCents,
  p.method
from demoSeed.payments p;

-- THE BOOKS. The opening balance, a year of monthly costs, and the entry of
-- every sent invoice, every payment and every void, each with the source the
-- app's hooks post it with. An entry is written as a draft with its lines
-- and then posted, which is when the ledger checks that it balances.

create table demoSeed.postings as
select
  'opening' as kind,
  a.thisMonth - interval '12 months' as postedOn,
  0::bigint as place,
  'Opening balance' as memo,
  null::text as source,
  null::text as sourceId,
  '1010' as debitCode,
  '3000' as creditCode,
  40000000::bigint as amountCents
from demoSeed.anchors a
union all
select
  'cost',
  cost.day,
  cost.place,
  cost.memo || ', ' || to_char(cost.day, 'FMMonth YYYY'),
  null,
  null,
  cost.code,
  '1010',
  cost.amountCents
from demoSeed.anchors a
cross join generate_series(0, 12) as back (k)
cross join lateral (
  select (a.thisMonth - make_interval(months => back.k))::date as firstDay
) month
cross join lateral (
  values
    (month.firstDay, 1, 'Rent', '6510', 720000::bigint),
    (month.firstDay + 4, 2, 'Software subscriptions', '6100', (260000 + floor(demoSeed.r('cost:software:' || back.k) * 60000)::int)::bigint),
    (month.firstDay + 14, 3, 'Marketing', '6400', (900000 + floor(demoSeed.r('cost:marketing:' || back.k) * 900000)::int)::bigint),
    (month.firstDay + 24, 4, 'Salaries and commissions', '6000', (11800000 + floor(demoSeed.r('cost:salaries:' || back.k) * 2400000)::int)::bigint)
) as cost (day, place, memo, code, amountCents)
where cost.day <= a.today
union all
select
  'invoice',
  i.issuedOn,
  i.number * 10,
  'INV-' || lpad(i.number::text, 4, '0') || ', ' || i.companyName,
  'invoice',
  i.id::text,
  '1100',
  '4000',
  i.amountCents
from demoSeed.invoices i
where i.issuedOn is not null
union all
select
  'payment',
  p.paidOn,
  p.number * 10 + 1,
  'Payment on INV-' || lpad(p.number::text, 4, '0') || ', ' || p.companyName,
  'invoice.payment',
  p.id::text,
  '1010',
  '1100',
  p.amountCents
from demoSeed.payments p;

create table demoSeed.transactions as
select
  demoSeed.id('transaction:' || row_number() over (order by p.postedOn, p.place, p.memo)) as id,
  row_number() over (order by p.postedOn, p.place, p.memo)::bigint as number,
  p.*
from demoSeed.postings p;

-- The reversal of each void invoice's entry, numbered after every other
-- transaction and dated the day of the void.
create table demoSeed.reversals as
select
  demoSeed.id('reversal:' || i.number) as id,
  (select max(t.number) from demoSeed.transactions t) + row_number() over (order by i.number) as number,
  t.id as reversesId,
  i.voidedOn as postedOn,
  'Void INV-' || lpad(i.number::text, 4, '0') || ', ' || i.companyName as memo,
  t.debitCode,
  t.creditCode,
  t.amountCents
from demoSeed.invoices i
join demoSeed.transactions t on t.source = 'invoice' and t.sourceId = i.id::text
where i.kind = 'void';

insert into accountingLedger.transactions (
  id,
  createdAt,
  updatedAt,
  postedOn,
  reference,
  memo,
  status,
  source,
  sourceId
)
select
  t.id,
  demoSeed.clock(t.postedOn::date, 'transaction:' || t.number),
  demoSeed.clock(t.postedOn::date, 'transaction:' || t.number),
  t.postedOn::date,
  accountingLedger.referenceOf(t.number),
  t.memo,
  'draft',
  t.source,
  t.sourceId
from demoSeed.transactions t
order by t.number;

insert into accountingLedger.entries (
  transactionId,
  accountId,
  debitCents,
  creditCents
)
select
  t.id,
  account.id,
  case when side.debit then t.amountCents else 0 end,
  case when side.debit then 0 else t.amountCents end
from demoSeed.transactions t
cross join lateral (
  values (true, t.debitCode), (false, t.creditCode)
) as side (debit, code)
join accountingLedger.accounts account on account.code = side.code;

update accountingLedger.transactions posted
set status = 'posted'
from demoSeed.transactions t
where t.id = posted.id;

insert into accountingLedger.transactions (
  id,
  createdAt,
  updatedAt,
  postedOn,
  reference,
  memo,
  status,
  reversesId
)
select
  r.id,
  demoSeed.clock(r.postedOn, 'reversal:' || r.number),
  demoSeed.clock(r.postedOn, 'reversal:' || r.number),
  r.postedOn,
  accountingLedger.referenceOf(r.number),
  r.memo,
  'draft',
  r.reversesId
from demoSeed.reversals r
order by r.number;

insert into accountingLedger.entries (
  transactionId,
  accountId,
  debitCents,
  creditCents
)
select
  r.id,
  account.id,
  case when side.debit then r.amountCents else 0 end,
  case when side.debit then 0 else r.amountCents end
from demoSeed.reversals r
cross join lateral (
  values (true, r.creditCode), (false, r.debitCode)
) as side (debit, code)
join accountingLedger.accounts account on account.code = side.code;

update accountingLedger.transactions posted
set status = 'posted'
from demoSeed.reversals r
where r.id = posted.id;

select setval(
  'accountingLedger.transactionNumbers'::regclass,
  (
    select max(numbered.number)
    from (
      select t.number from demoSeed.transactions t
      union all
      select r.number from demoSeed.reversals r
    ) numbered
  )
);

drop schema demoSeed cascade;
