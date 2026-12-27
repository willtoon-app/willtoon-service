#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Events delivered at the same moment (run by schema_pg.sh after schema_pg.sql, same throwaway database): two psql
# sessions at once, with a test-only trigger that makes each row's insert slow (so that without the lock both would read
# "no record yet").
# A deleted account's dispute events: each dispute must end with one record and the purchase as the events say: a take +
# its reversal = claimable again; two deliveries of one take = one open dispute that its reversal ends; a take + a lost
# end = void.
# Two refunds of one order (each event says what was refunded so far: refund_part with p_cumulative, retained_refund):
# what is recorded adds up to the later total, whichever comes first, never to the sum of both.
# The operator marks a refund paid (mark_refund_paid) while the account's deletion, the refund's own event or the same
# call runs: it is paid once, in the place where its record is, and no row stays in a deleted account's ledger.
# A dispute won while a refund's row waits: the credits it gave back are not left beside the refunded money.
# A project that ends while its purchase is closed, or opened again: its credits go (or come back) with the purchase.
# A failure on our side that gives used credits back while the refund's two steps run, or a dispute comes: never credits
# beside the money, never unused credits counted as used ones.
# Pages of the free one-page translator asked for at once (ONEPAGE_AT_ONCE sessions, 60): never more than its two limits.
# Refunds of used credits of one mailbox (living and deleted accounts, a new one): every one sees the others, so the
# second blocks; no deadlock.
set -u
U="$PGTEST_URL"
q() { psql "$U" -v ON_ERROR_STOP=1 -qAt -c "$1"; }
fails=0
eq() {   # name, got, want
  if [ "$2" == "$3" ]; then echo "  ok   | $1"; else echo "  FAIL | $1 | got $2, want $3"; fails=$((fails + 1)); fi
}
q "create function public.zz_race_slow() returns trigger language plpgsql as \$f\$ begin perform pg_sleep(1); return new; end \$f\$;
   create trigger zz_race_slow before insert on retention.records for each row when (new.kind = 'dispute')
     execute function public.zz_race_slow();" || exit 1
USER_ID=$(q "insert into auth.users (id) values (gen_random_uuid()) returning id;")
for o in race_a race_b race_c; do
  q "insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at)
       values ('$USER_ID', 100, 'purchase:polar', 'polar:$o', 1000, 'USD', now() - interval '20 days');" || exit 1
done
q "select public.retire_account('$USER_ID', false, false);" > /dev/null || exit 1
both() {   # two calls at the same moment, each in its own session; prints the two states in call order
  local a b
  q "select ($1)->>'state';" > "$TMPDIR_RACE/a" &
  q "select ($2)->>'state';" > "$TMPDIR_RACE/b" &
  wait
  a=$(cat "$TMPDIR_RACE/a"); b=$(cat "$TMPDIR_RACE/b")
  echo "$a $b"
}
TMPDIR_RACE=$(mktemp -d)
note() { q "select concat_ws('/', left(note, 15), amount_minor) from retention.records where kind = 'purchase' and provider_ref = '$1';"; }
disputes() { q "select count(*) || ' ' || coalesce(string_agg(left(note, 12), ','), '') from retention.records where kind = 'dispute' and provider_ref like '$1:%';"; }

echo "== deleted account: dispute events at the same moment"
# a take and its reversal at once: either order ends claimable, one record
s=$(both "public.dispute_take('polar', 'race_a', 'dispute', 'dsp_1')" "public.dispute_back('polar', 'race_a', 'dispute', 'dsp_1')")
case "$s" in "taken back"|"late early") r=ok ;; *) r="$s" ;; esac
eq "take + back at once: one runs after the other" "$r" "ok"
eq "take + back at once: one dispute record" "$(disputes race_a | cut -d' ' -f1)" "1"
eq "take + back at once: claimable again" "$(note race_a)" "claimable until/900"
eq "take + back at once: the claim works" "$(q "select public.claim_refund('race_a')->>'claimed';")" "1"
# one take delivered twice at once: one open dispute; its reversal ends it
s=$(both "public.dispute_take('polar', 'race_b', 'dispute', 'dsp_1')" "public.dispute_take('polar', 'race_b', 'dispute', 'dsp_1')")
case "$s" in "taken open"|"open taken") r=ok ;; *) r="$s" ;; esac
eq "a take twice at once: taken once" "$r" "ok"
eq "a take twice at once: one open record" "$(disputes race_b)" "1 dispute open"
eq "a take twice at once: void meanwhile" "$(note race_b)" "void dispute; w/0"
eq "a take twice at once: its reversal: back" "$(q "select public.dispute_back('polar', 'race_b', 'dispute', 'dsp_1')->>'state';")" "back"
eq "a take twice at once: claimable again" "$(note race_b)" "claimable until/900"
# a take and a lost end at once: void either way, one record
s=$(both "public.dispute_take('polar', 'race_c', 'dispute', 'dsp_1')" "public.dispute_end('polar', 'race_c', 'dispute', 'dsp_1')")
case "$s" in "taken ended"|"late ended") r=ok ;; *) r="$s" ;; esac
eq "take + lost at once: one runs after the other" "$r" "ok"
eq "take + lost at once: one lost record" "$(disputes race_c)" "1 dispute lost"
eq "take + lost at once: void, no claim" "$(note race_c)/$(q "select public.claim_refund('race_c')->>'claimed';")" "void dispute; w/0/0"
# the index: a second record of one dispute is refused
eq "one record per dispute (the index)" "$(q "insert into retention.records (retention_id, kind, record_date, provider, provider_ref, note, delete_after)
    select retention_id, 'dispute', current_date, provider, provider_ref, 'dispute open', current_date + 1 from retention.records
    where kind = 'dispute' and provider_ref like 'race_c:%';" 2>&1 | grep -c 'records_dispute_key')" "1"

echo "== a dispute event while the account's deletion runs"
# the deletion holds the account (retire_account, then 2 s more in its transaction); the event comes 1 s in, waits for
# it, and must then act on the kept record (never write to the ledger of a deleted account)
during_delete() {   # user, the call -> "<kept_in> <state>"
  local r
  q "select public.retire_account('$1', false, false); select pg_sleep(2);" > /dev/null &
  sleep 1
  r=$(q "select concat_ws(' ', x->>'kept_in', x->>'state') from (select $2 as x) s;")
  wait
  echo "$r"
}
gone_ok() {   # user: no ledger row left, and the sign-in user can go (the Worker's Auth delete)
  echo "$(q "select count(*) from public.credits_ledger where user_id = '$1';") $(q "delete from auth.users where id = '$1' returning 'deleted';" 2>&1 | head -1)"
}
buyer() {   # order -> a new account with one purchase of 100 credits 20 days ago
  local u
  u=$(q "insert into auth.users (id) values (gen_random_uuid()) returning id;")
  q "insert into public.credits_ledger (user_id, delta, reason, ref, amount_minor, currency, created_at)
       values ('$u', 100, 'purchase:polar', 'polar:$1', 1000, 'USD', now() - interval '20 days');" > /dev/null
  echo "$u"
}
U_del_take=$(buyer del_take)
U_del_end=$(buyer del_end)
U_del_back=$(buyer del_back)
eq "a take during the deletion: the kept record's" "$(during_delete "$U_del_take" "public.dispute_take('polar', 'del_take', 'dispute', 'dsp_1')")" "deleted taken"
eq "a take during the deletion: void, no claim" "$(note del_take)/$(q "select public.claim_refund('del_take')->>'claimed';")" "void dispute; w/0/0"
eq "a take during the deletion: nothing in the ledger, the sign-in user goes" "$(gone_ok "$U_del_take")" "0 deleted"
eq "a lost end during the deletion: the kept record's" "$(during_delete "$U_del_end" "public.dispute_end('polar', 'del_end', 'dispute', 'dsp_1')")" "deleted ended"
eq "a lost end during the deletion: void, lost, no claim" "$(note del_end)/$(disputes del_end)/$(q "select public.claim_refund('del_end')->>'claimed';")" "void dispute; w/0/1 dispute lost/0"
eq "a lost end during the deletion: nothing in the ledger, the sign-in user goes" "$(gone_ok "$U_del_end")" "0 deleted"
q "select public.dispute_take('polar', 'del_back', 'dispute', 'dsp_1');" > /dev/null
eq "a won back during the deletion: the kept record's" "$(during_delete "$U_del_back" "public.dispute_back('polar', 'del_back', 'dispute', 'dsp_1')")" "deleted back"
eq "a won back during the deletion: claimable again, the claim pays" "$(note del_back)/$(q "select public.claim_refund('del_back')->>'claimed';")" "claimable until/900/1"
eq "a won back during the deletion: nothing in the ledger, the sign-in user goes" "$(gone_ok "$U_del_back")" "0 deleted"

echo "== the operator marks a refund paid while something else runs"
listed() { q "select count(*) from public.refunds_owed() where order_ref = '$1';"; }
U_mark_del=$(buyer mark_del)
q "select public.request_refund('$U_mark_del', array['mark_del']);" > /dev/null
eq "marked paid during the deletion: the kept record's" "$(during_delete "$U_mark_del" "public.mark_refund_paid('mark_del')")" "deleted"
eq "marked paid during the deletion: paid, not listed" "$(note mark_del | cut -c1-5)/$(listed mark_del)" "paid /0"
eq "marked paid during the deletion: nothing in the ledger, the sign-in user goes" "$(gone_ok "$U_mark_del")" "0 deleted"
# two calls, the second while the first one's transaction runs -> "<first's reason or ok> <second's>"
marks() {
  q "begin; select coalesce(x->>'reason', x->>'state', 'ok') from (select $1 as x) s; select pg_sleep(1.5); commit;" > "$TMPDIR_RACE/m1" &
  sleep 0.5
  q "select coalesce(x->>'reason', x->>'state', 'ok') from (select $2 as x) s;" > "$TMPDIR_RACE/m2" 2>&1
  wait
  echo "$(head -1 "$TMPDIR_RACE/m1") $(head -1 "$TMPDIR_RACE/m2")"
  rm -f "$TMPDIR_RACE/m1" "$TMPDIR_RACE/m2"
}
paid_rows() { q "select count(*) || '=' || coalesce(sum(amount_minor), 0) from public.credits_ledger where lot = 'polar:$1' and reason like 'refund:%';"; }
U_mark_ev=$(buyer mark_ev)
q "select public.request_refund('$U_mark_ev', array['mark_ev']);" > /dev/null
eq "marked paid while the refund's event runs: not owed any more" \
  "$(marks "public.refund_part('$U_mark_ev', 'polar', 'polar:mark_ev', 'refund:polar:mark_ev:900', 900, 'USD', true, true)" "public.mark_refund_paid('mark_ev')")" "written not_owed"
eq "marked paid while the refund's event runs: one record of it" "$(paid_rows mark_ev)/$(listed mark_ev)" "1=900/0"
U_mark_two=$(buyer mark_two)
q "select public.request_refund('$U_mark_two', array['mark_two']);" > /dev/null
eq "marked paid twice at once: once" "$(marks "public.mark_refund_paid('mark_two')" "public.mark_refund_paid('mark_two')")" "ok not_owed"
eq "marked paid twice at once: one record of it" "$(paid_rows mark_two)/$(listed mark_two)" "1=900/0"

echo "== refunds of one order at the same moment"
q "create trigger zz_race_slow before insert on public.credits_ledger for each row when (new.reason like 'refund:%')
     execute function public.zz_race_slow();
   create trigger zz_race_slow_kept before insert on retention.records for each row when (new.kind = 'refund')
     execute function public.zz_race_slow();" || exit 1
# the first call, then, while its transaction still runs (its insert takes 1 s), the others; prints the states in order
while_first() {
  local i=0 out=""
  for call in "$@"; do
    q "select ($call)->>'state';" > "$TMPDIR_RACE/w$i" &
    [ "$i" -eq 0 ] && sleep 0.4
    i=$((i + 1))
  done
  wait
  for i in $(seq 0 $(($# - 1))); do out="$out $(cat "$TMPDIR_RACE/w$i")"; rm -f "$TMPDIR_RACE/w$i"; done
  echo "${out# }"
}
part() { echo "public.refund_part('$1', 'polar', 'polar:$2', 'refund:polar:$2:$3', $3, 'USD', $4, true)"; }   # user, order, so far, on the lot
kept_part() { echo "public.retained_refund('polar', '$1', '$2', false, $2, 1000, $2, 'USD', true)"; }
rows() { q "select coalesce(string_agg(amount_minor::text, '+' order by id), '') || '=' || coalesce(sum(amount_minor), 0)
  from public.credits_ledger where ref like 'refund:polar:$1:%';"; }
kept_sum() { q "select count(*) || '=' || coalesce(sum(amount_minor), 0) from retention.records where kind = 'refund' and provider_ref like 'polar:$1:%';"; }
line() { q "select x->>'amount_minor' from jsonb_array_elements(public.credit_lots('$1')->'lots') x;"; }
U1=$(buyer part_up)
eq "200, then 500 while it runs: both written" "$(while_first "$(part "$U1" part_up 200 false)" "$(part "$U1" part_up 500 false)")" "written written"
eq "200, then 500 while it runs: 500 in all" "$(rows part_up)" "200+300=500"
eq "200, then 500 while it runs: the refund line pays the rest" "$(line "$U1")" "400"
U2=$(buyer part_down)
eq "500, then 200 while it runs: the older one is not written" "$(while_first "$(part "$U2" part_down 500 false)" "$(part "$U2" part_down 200 false)")" "written old"
eq "500, then 200 while it runs: 500 in all" "$(rows part_down)" "500=500"
eq "500, then 200 while it runs: the refund line pays the rest" "$(line "$U2")" "400"
U3=$(buyer part_many)
while_first "$(part "$U3" part_many 100 false)" "$(part "$U3" part_many 700 false)" "$(part "$U3" part_many 300 false)" \
  "$(part "$U3" part_many 500 false)" "$(part "$U3" part_many 200 false)" "$(part "$U3" part_many 700 false)" > /dev/null
eq "six at once: the highest total in all" "$(rows part_many | cut -d= -f2)" "700"
eq "six at once: the refund line pays the rest" "$(line "$U3")" "200"
# after the account's own refund (900 owed): the rows name the purchase
U4=$(buyer part_closed)
q "select public.request_refund('$U4', array['part_closed']);" > /dev/null
eq "closed: 400, then 900 while it runs" "$(while_first "$(part "$U4" part_closed 400 true)" "$(part "$U4" part_closed 900 true)")" "written written"
eq "closed: 900 in all, nothing owed" "$(rows part_closed)/$(q "select count(*) from public.refunds_owed() where order_ref = 'part_closed';")" "400+500=900/0"
# the account's own refund while a part runs: it waits and pays the rest; the other way round the part finds it closed
U5=$(buyer part_own)
q "select ($(part "$U5" part_own 300 false))->>'state';" > "$TMPDIR_RACE/a" &
sleep 0.4
own=$(q "select public.request_refund('$U5', array['part_own'])->'refunded'->0->>'amount_minor';"); wait
eq "the account's own refund while a part of 300 runs: 600" "$(cat "$TMPDIR_RACE/a") $own" "written 600"
# a deleted account's kept purchase
U6=$(buyer part_kept)
q "select public.retire_account('$U6', true, false);" > /dev/null
eq "deleted: 200, then 500 while it runs" "$(while_first "$(kept_part part_kept 200)" "$(kept_part part_kept 500)")" "done done"
eq "deleted: 500 in all, 400 still owed" "$(kept_sum part_kept)/$(q "select amount_minor from public.refunds_owed() where order_ref = 'part_kept';")" "2=500/400"
U7=$(buyer part_kept2)
q "select public.retire_account('$U7', true, false);" > /dev/null
eq "deleted: 500, then 200 while it runs" "$(while_first "$(kept_part part_kept2 500)" "$(kept_part part_kept2 200)")" "done old"
eq "deleted: 500 in all, 400 still owed (2)" "$(kept_sum part_kept2)/$(q "select amount_minor from public.refunds_owed() where order_ref = 'part_kept2';")" "1=500/400"
q "drop trigger zz_race_slow on public.credits_ledger; drop trigger zz_race_slow_kept on retention.records;" || exit 1

echo "== a refund's event while a dispute is decided"
U_open=$(buyer race_open)
q "select public.dispute_take('polar', 'race_open', 'dispute', 'dsp_1');" > /dev/null
eq "the dispute won while the refund's row waits: open, looked at again" \
  "$(marks "public.dispute_back('polar', 'race_open', 'dispute', 'dsp_1')" "$(part "$U_open" race_open 1000 true)")" "back open"
eq "the dispute won while the refund's row waits: nothing written, the credits there" \
  "$(rows race_open)/$(q "select lot_unused from public.paid_lots('$U_open', 0);")" "=0/100"

echo "== refunds of used credits of one mailbox at the same moment"
# the first call, its transaction held open for 1.5 s, and meanwhile the others at once; prints the states in order
held() {
  local i=0 out=""
  for call in "$@"; do
    if [ "$i" -eq 0 ]; then
      q "begin; select coalesce(x->>'state', 'ok') from (select $call as x) s; select pg_sleep(1.5); commit;" > "$TMPDIR_RACE/h$i" 2>&1 &
      sleep 0.5
    else
      q "select coalesce(x->>'state', 'ok') from (select $call as x) s;" > "$TMPDIR_RACE/h$i" 2>&1 &
    fi
    i=$((i + 1))
  done
  wait
  for i in $(seq 0 $(($# - 1))); do out="$out $(head -1 "$TMPDIR_RACE/h$i")"; rm -f "$TMPDIR_RACE/h$i"; done
  echo "${out# }"
}
H1=$(printf '%064d' 1); H2=$(printf '%064d' 2); H3=$(printf '%064d' 3); H4=$(printf '%064d' 4); H5=$(printf '%064d' 5); H6=$(printf '%064d' 6)
mailbox() { q "update public.profiles set free_mail_hash = '$2' where id = '$1';" > /dev/null; }   # user, hash
used_buyer() {   # order, hash -> a new account of that mailbox, 40 of its 100 credits used
  local u
  u=$(buyer "$1"); mailbox "$u" "$2"
  q "insert into public.credits_ledger (user_id, delta, reason, ref, asked, agreed) values ('$u', -40, 'hold', 'hold:race:$1', 'quote', 40);" > /dev/null
  echo "$u"
}
gone_buyer() { local u; u=$(used_buyer "$1" "$2"); q "select public.retire_account('$u', true, false);" > /dev/null; }
all_back() { echo "public.retained_refund('polar', '$1', '1000', true, 1000, 1000, 1000, 'USD', true)"; }
blocks() { q "select count(*) || '/' || count(block_until) from public.used_refunds where mail_hash = '$1';"; }
blocked() { q "select coalesce(string_agg(case when refund_block_until > now() then 'blocked' else 'free' end, ',' order by created_at, id), 'none')
  from public.profiles where free_mail_hash = '$1';"; }
# two deleted accounts of one mailbox; a living one of it
gone_buyer used_a1 "$H1"; gone_buyer used_a2 "$H1"
U_live1=$(buyer used_a3); mailbox "$U_live1" "$H1"
eq "two deleted accounts: both taken" "$(held "$(all_back used_a1)" "$(all_back used_a2)")" "done done"
eq "two deleted accounts: two counted, one block" "$(blocks "$H1")" "2/1"
eq "two deleted accounts: the living one of the mailbox blocked" "$(blocked "$H1")" "blocked"
# a living account's and a deleted one's, either first
gone_buyer used_b1 "$H2"
U_live2=$(used_buyer used_b2 "$H2")
held "public.record_used_refund('$U_live2', 'polar:used_b2', 40, 400, 'USD', 'polar')" "$(all_back used_b1)" > /dev/null
eq "a living account's, then a deleted one's: two counted, one block" "$(blocks "$H2")/$(blocked "$H2")" "2/1/blocked"
gone_buyer used_c1 "$H3"
U_live3=$(used_buyer used_c2 "$H3")
held "$(all_back used_c1)" "public.record_used_refund('$U_live3', 'polar:used_c2', 40, 400, 'USD', 'polar')" > /dev/null
eq "a deleted account's, then a living one's: two counted, one block" "$(blocks "$H3")/$(blocked "$H3")" "2/1/blocked"
# two living accounts and a deleted one of a mailbox, all at once, with the refund's own row (p_paid): no deadlock
gone_buyer used_d1 "$H4"
U_d2=$(used_buyer used_d2 "$H4"); U_d3=$(used_buyer used_d3 "$H4")
q "select public.request_refund('$U_d2', array['used_d2']); select public.request_refund('$U_d3', array['used_d3']);" > /dev/null
whole_part() { echo "public.refund_part('$1', 'polar', 'polar:$2', 'refund:polar:$2:1000', 1000, 'USD', true, true, 100)"; }
eq "three of one mailbox at once: all taken" "$(held "$(whole_part "$U_d2" used_d2)" "$(whole_part "$U_d3" used_d3)" "$(all_back used_d1)")" "written written done"
eq "three of one mailbox at once: three counted, two blocks" "$(blocks "$H4")" "3/2"
# a new account of the mailbox decides its free allowance at the moment of the second refund
gone_buyer used_e1 "$H5"; gone_buyer used_e2 "$H5"
q "select $(all_back used_e1);" > /dev/null
U_new=$(q "insert into auth.users (id) values (gen_random_uuid()) returning id;")
held "$(all_back used_e2)" "public.free_decide('$U_new', '$H5', false, null, 2, 5, 12)" > /dev/null
eq "a new account of the mailbox at that moment: blocked" "$(blocks "$H5")/$(blocked "$H5")" "2/1/blocked"
gone_buyer used_f1 "$H6"; gone_buyer used_f2 "$H6"
q "select $(all_back used_f1);" > /dev/null
U_new2=$(q "insert into auth.users (id) values (gen_random_uuid()) returning id;")
held "public.free_decide('$U_new2', '$H6', false, null, 2, 5, 12)" "$(all_back used_f2)" > /dev/null
eq "a new account of the mailbox a moment before: blocked" "$(blocks "$H6")/$(blocked "$H6")" "2/1/blocked"
# the account's mailbox changes while its refund waits: counted for the new one
U_mv=$(used_buyer used_g1 "$H1")
q "begin; update public.profiles set free_mail_hash = '$(printf '%064d' 7)' where id = '$U_mv'; select pg_sleep(1.5); commit;" > /dev/null &
sleep 0.5
q "select public.record_used_refund('$U_mv', 'polar:used_g1', 40, 400, 'USD', 'polar');" > /dev/null
wait
eq "the mailbox changed meanwhile: the new one's" "$(blocks "$(printf '%064d' 7)")/$(blocks "$H1")" "1/0/2/1"

echo "== a project that ends while its purchase is closed or opened again"
running() {   # order, credits held -> a new account with a purchase of 100 credits and a project at work
  local u
  u=$(buyer "$1")
  q "select public.hold_credits('$u', 'job', $2, 0, now() - interval '1 hour', null, 'quote', $2);" > /dev/null
  echo "$u"
}
ends() { echo "public.settle_credits('$1', 'job', $2, 1, 1)"; }   # user, credits used
has() { q "select concat_ws('/', x->>'balance', x->>'free', x->>'paid') from (select public.credit_lots('$1') as x) s;"; }
dsp() { echo "public.dispute_$1('polar', '$2', 'dispute', 'dsp_1')"; }
A1=$(running late_a1 30)
eq "disputed, and the project ends meanwhile" "$(marks "$(dsp take late_a1)" "$(ends "$A1" 10)")" "taken ok"
eq "disputed, and the project ends meanwhile: nothing left" "$(has "$A1")" "0/0/0"
eq "... won: all but the used ones are paid ones again" "$(q "select $(dsp back late_a1)->>'state';")/$(has "$A1")" "back/90/0/90"
A2=$(running late_a2 30)
eq "the project ends, and the dispute meanwhile" "$(marks "$(ends "$A2" 10)" "$(dsp take late_a2)")/$(has "$A2")" "ok taken/0/0/0"
eq "... won: the same" "$(q "select $(dsp back late_a2)->>'state';")/$(has "$A2")" "back/90/0/90"
A3=$(running late_a3 30)
q "select $(dsp take late_a3);" > /dev/null
eq "won, and the project ends meanwhile" "$(marks "$(dsp back late_a3)" "$(ends "$A3" 10)")/$(has "$A3")" "back ok/90/0/90"
A4=$(running late_a4 30)
q "select $(dsp take late_a4);" > /dev/null
eq "the project ends, and the dispute is won meanwhile" "$(marks "$(ends "$A4" 10)" "$(dsp back late_a4)")/$(has "$A4")" "ok back/90/0/90"
A5=$(running late_a5 30)
q "select $(dsp take late_a5);" > /dev/null
eq "the whole price refunded beside the dispute, and the project ends meanwhile" "$(marks "$(part "$A5" late_a5 1000 true)" "$(ends "$A5" 0)")" "written ok"
eq "... won: gone with the money" "$(q "select $(dsp back late_a5)->>'state';")/$(has "$A5")" "back/0/0/0"
A6=$(running late_a6 30)
q "select $(dsp take late_a6);" > /dev/null
eq "the project ends, and the whole price is refunded meanwhile" "$(marks "$(ends "$A6" 0)" "$(part "$A6" late_a6 1000 true)")" "ok written"
eq "... won: gone with the money (2)" "$(q "select $(dsp back late_a6)->>'state';")/$(has "$A6")" "back/0/0/0"
A7=$(running late_a7 30)
eq "the operator's refund while the project ends: it waited, all 100 are owed" \
  "$(marks "$(ends "$A7" 0)" "public.operator_refund('late_a7', 'closure')")/$(has "$A7")/$(q "select credits from public.refunds_owed() where order_ref = 'late_a7';")" "ok ok/0/0/0/100"
A8=$(buyer late_a8)
eq "a project starts while the dispute takes the credits: it gets none" \
  "$(marks "$(dsp take late_a8)" "public.hold_credits('$A8', 'job', 30, 0, now() - interval '1 hour', null, 'quote', 30)" | cut -d' ' -f1)/$(has "$A8")" "taken/0/0/0"
A9=$(running late_a9 100)
q "select $(dsp take late_a9);" > /dev/null
eq "all of it held, the dispute won while the refund's row waits: open, looked at again" \
  "$(marks "$(dsp back late_a9)" "public.refund_part('$A9', 'polar', 'polar:late_a9', 'refund:polar:late_a9:1000', 1000, 'USD', true, true, 100, true)")" "back open"
A10=$(running late_a10 30)
eq "charged back by hand, and the project ends meanwhile" "$(marks "public.record_chargeback('late_a10', 'fraud')" "$(ends "$A10" 0)" | cut -d' ' -f2)/$(has "$A10")" "ok/0/0/0"

echo "== used credits given back while a refund or a dispute runs"
used30() { local u; u=$(running "$1" 30); q "select $(ends "$u" 30);" > /dev/null; echo "$u"; }   # order -> 30 of its 100 used
gives() { echo "public.settle_credits('$1', 'job', $2, 1, 1, true)"; }   # user, credits that stay used
takes() { echo "public.request_refund('$1', array['$2'], false, true)"; }   # user, order: the first step of a refund at the reseller
marked() { q "select coalesce(sum(credits), 0) from public.used_refunds where user_id = '$1';"; }
B1=$(used30 late_b1)
q "select $(takes "$B1" late_b1);" > /dev/null
eq "the refund's row, and the credits come back meanwhile" "$(marks "$(whole_part "$B1" late_b1)" "$(gives "$B1" 0)")" "written ok"
eq "... gone with the money, none counted" "$(has "$B1")/$(marked "$B1")" "0/0/0/0"
B2=$(used30 late_b2)
q "select $(takes "$B2" late_b2);" > /dev/null
eq "the credits come back, and the refund's row meanwhile" "$(marks "$(gives "$B2" 0)" "$(whole_part "$B2" late_b2)")" "ok written"
eq "... the same" "$(has "$B2")/$(marked "$B2")" "0/0/0/0"
B3=$(used30 late_b3)
eq "the take, and the credits come back between it and the row" "$(marks "$(takes "$B3" late_b3)" "$(gives "$B3" 10)")" "ok ok"
q "select $(whole_part "$B3" late_b3);" > /dev/null
eq "... gone with the money, the 10 that stay used are counted" "$(has "$B3")/$(marked "$B3")" "0/0/0/10"
B4=$(used30 late_b4)
eq "the credits come back, and the take meanwhile" "$(marks "$(gives "$B4" 10)" "$(takes "$B4" late_b4)")" "ok ok"
q "select $(whole_part "$B4" late_b4);" > /dev/null
eq "... the same" "$(has "$B4")/$(marked "$B4")" "0/0/0/10"
B5=$(used30 late_b5)
q "select public.request_refund('$B5', array['late_b5']);" > /dev/null
eq "after the account's own refund: the credits come back, and a dispute meanwhile" "$(marks "$(gives "$B5" 0)" "$(dsp take late_b5)")/$(has "$B5")" "ok taken/0/0/0"
eq "... won: the account's again" "$(q "select $(dsp back late_b5)->>'state';")/$(has "$B5")" "back/30/30/0"
B6=$(used30 late_b6)
q "select public.request_refund('$B6', array['late_b6']);" > /dev/null
eq "the dispute, and the credits come back meanwhile" "$(marks "$(dsp take late_b6)" "$(gives "$B6" 0)")/$(has "$B6")" "taken ok/0/0/0"
eq "... won: the same" "$(q "select $(dsp back late_b6)->>'state';")/$(has "$B6")" "back/30/30/0"
echo "== given-back credits that a new project holds or used, and the purchase is closed once more"
again() {   # order -> refunded by the account (70), 30 given back since and held by the new project 'next'
  local u; u=$(used30 "$1")
  q "select public.request_refund('$u', array['$1']); select $(gives "$u" 0);
     select public.hold_credits('$u', 'next', 30, 0, now() - interval '1 hour', null, 'quote', 30);" > /dev/null
  echo "$u"
}
next() { echo "public.settle_credits('$1', 'next', $2, 1, 1, $3)"; }   # user, used in all, our failure
C1=$(again late_c1)
eq "charged back by hand, and the new project ends meanwhile" "$(marks "public.record_chargeback('late_c1', 'fraud')" "$(next "$C1" 0 false)" | cut -d' ' -f2)/$(has "$C1")" "ok/0/0/0"
C2=$(again late_c2)
eq "the new project ends, and the chargeback meanwhile" "$(marks "$(next "$C2" 0 false)" "public.record_chargeback('late_c2', 'fraud')" | cut -d' ' -f1)/$(has "$C2")" "ok/0/0/0"
C3=$(again late_c3)
eq "a dispute, and the new project ends meanwhile" "$(marks "$(dsp take late_c3)" "$(next "$C3" 0 false)")/$(has "$C3")" "taken ok/0/0/0"
eq "... won: the account's again" "$(q "select $(dsp back late_c3)->>'state';")/$(has "$C3")" "back/30/30/0"
C4=$(again late_c4)
q "select $(next "$C4" 30 false);" > /dev/null
eq "all of it used, the refund's row, and the new project fails meanwhile" "$(marks "$(whole_part "$C4" late_c4)" "$(next "$C4" 0 true)")/$(has "$C4")/$(marked "$C4")" "written ok/0/0/0/0"
q "delete from public.used_refunds where user_id in ('$B3', '$B4');" > /dev/null

echo "== the free one-page translator: many pages asked for at the same moment"
many() {   # n, visitor's limit, day's limit, one network for all (1) or one each (0) -> how many were let in / by the visitor's / by the day's limit refused
  local i net
  for i in $(seq 1 "$1"); do
    net="'visitor'"; [ "$4" == 0 ] && net="'visitor$i'"
    q "select coalesce(v->>'why', 'in') from public.onepage_take(md5(gen_random_uuid()::text), md5($net) || md5('x'), $2, $3) v;" > "$TMPDIR_RACE/m$i" &
  done
  wait
  echo "$(cat "$TMPDIR_RACE"/m* | grep -c '^in$')/$(cat "$TMPDIR_RACE"/m* | grep -c '^visitor$')/$(cat "$TMPDIR_RACE"/m* | grep -c '^day$')"
  rm -f "$TMPDIR_RACE"/m*
}
rounds() {   # n, day's limit, rounds -> how many were let in each time, all of them made before the next
  local k r=""
  for k in $(seq 1 "$3"); do
    r="$r $(many "$1" 3 "$2" 0 | cut -d/ -f1)"
    q "select count(public.onepage_end(id, true, 10)) from public.onepage_runs where state = 'open';" > /dev/null
  done
  echo "${r# }"
}
M="${ONEPAGE_AT_ONCE:-60}"
eq "$M at once from one network: three" "$(many "$M" 3 1000 1)" "3/$((M - 3))/0"
eq "... and the day's count says so" "$(q "select taken || '/' || no_visitor from public.onepage_days;")" "3/$((M - 3))"
eq "$M at once from as many networks, 53 a day (3 are at work): 15 at a time, 50 in all" "$(rounds "$M" 53 5)" "12 15 15 8 0"
eq "... and the day's count says so" "$(q "select taken || '/' || made from public.onepage_days;")" "53/53"
q "update public.onepage_days set failed = 40;" > /dev/null
eq "$M at once, 60 a day, 53 begun and 40 of them failed: 30 are given back, so 37" "$(rounds "$M" 60 4)" "15 15 7 0"
q "update public.onepage_days set made = 0, failed = 0;" > /dev/null
q "update public.onepage_runs set at = now() - interval '2 hours', state = 'open';" > /dev/null
for i in 1 2 3 4; do q "select public.onepage_clean();" > /dev/null & done
for i in $(q "select id from public.onepage_runs order by md5(id) limit 20;"); do q "select public.onepage_end('$i', true, 10);" > /dev/null & done   # (each in a call of its own, as the Worker does)
wait
eq "the clean-up four times at once and the pages' own ends: each page ended once" "$(q "select made + failed || '/' || (select count(*) from public.onepage_runs where state = 'open') from public.onepage_days;")" "90/0"
q "delete from public.onepage_runs; update public.onepage_days set taken = 0, failed = 0, micro = 190000 - 2 * 12000 + 1;" > /dev/null
eq "$M at once on a day with money for one dear page more" "$(many "$M" 3 1000 0)" "1/0/0"
q "delete from public.onepage_runs; delete from public.onepage_days;" > /dev/null

q "drop trigger zz_race_slow on retention.records; drop function public.zz_race_slow();" || exit 1
rm -f "$TMPDIR_RACE/a" "$TMPDIR_RACE/b"; rmdir "$TMPDIR_RACE"
if [ "$fails" -ne 0 ]; then echo "schema_pg_race: $fails failed"; exit 1; fi
echo "schema_pg_race: ok"
