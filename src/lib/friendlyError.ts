// Shared helper to translate raw Supabase / Postgres error messages into human copy.
// Audit P2: the app was surfacing raw "duplicate key value violates unique constraint..."
// style strings via alert() and addToast(). Map the common cases to plain language,
// send the raw text to console.error so devs can still debug.

import { noteError } from './recentErrors';

export function friendlyError(raw: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const msg = String((raw as { message?: string } | undefined)?.message ?? raw ?? '').trim();
  const code = ((raw as { code?: string } | undefined)?.code ?? '').toString();
  if (msg) { console.error('[app error]', code || '(no code)', msg); noteError(code ? `${code} ${msg}` : msg); }
  if (!msg) return fallback;
  // A sentence its thrower already wrote for the user and marked `plain` (Playbook's server replies and
  // data layer): show it as it is, whatever its length, and never through the keyword tests below.
  if ((raw as { plain?: boolean } | undefined)?.plain === true) return msg;
  const l = msg.toLowerCase();

  // Postgres constraint violations
  if ((code === '23505' || l.includes('duplicate key')) && l.includes('listing_templates_name')) return 'A template with this name already exists — open it to edit, or use a different name.';
  if ((code === '23505' || l.includes('duplicate key')) && l.includes('short_code')) return 'This short code is already taken. Try a different one.';
  if ((code === '23505' || l.includes('duplicate key')) && l.includes('link_check_approvals')) return 'This link is already marked correct.';
  if ((code === '23505' || l.includes('duplicate key')) && l.includes('cash_challan_customers')) return 'A customer with this name already exists — open that contact instead.';
  if ((code === '23505' || l.includes('duplicate key')) && l.includes('flow_people_name_key')) return 'That name is already on the Flow people list for this kind of person.';
  // Flow floor sign-in (flow_person_set_login): the database names what is missing.
  if (l.includes('flow_login_pin_needed')) return 'Type a 4-digit PIN for this phone number.';
  if (l.includes('flow_login_phone') || l.includes('flow_people_phone_check')) return 'Type the 10-digit phone number.';
  if (l.includes('flow_login_pin')) return 'The PIN is 4 digits.';
  if (l.includes('flow_login_no_person')) return 'That person is no longer on the list. Close this and look again.';
  if (l.includes('only an admin or manager can set a phone number and pin')) return 'Only an admin or manager can set a phone number and PIN.';
  if (code === '23505' || l.includes('duplicate key')) return 'A record with these details already exists.';
  if (code === '23503' || l.includes('foreign key')) return 'Cannot complete — this item is still referenced elsewhere.';
  // apply_return_credit's refusals for a challan counted in a cash handover
  // are already human ("… unless that handover is reopened by an admin") —
  // show them verbatim, before the length fallback below can swallow them.
  if (l.includes('unless that handover is reopened')) return msg;
  // The generic challan-lock trigger fires from OTHER paths too (edit/delete
  // forms) with terse text — translate it into what the user can actually do.
  if (l.includes('counted inside a confirmed or pending cash handover')) {
    return 'This challan’s money falls inside a cash-handover period that was already counted (or is awaiting confirmation). Sealed periods can’t change — try again after the period ends, or ask an admin to reopen that handover.';
  }
  if (l.includes('cash handover period') || l.includes('confirmed and is a permanent') || l.includes('permanent financial record') || l.includes('period start of a confirmed or pending')) return msg; // Pass through specific lock-period errors
  if (l.includes('chk_challan_status')) return 'Invalid challan status — Draft challans are no longer supported. Refresh the app to get the latest version.';
  if (l.includes('chk_return_requires_source')) return 'Returns must be linked to a source invoice.';

  // Purchase Orders
  if ((code === '23505' || l.includes('duplicate key')) && l.includes('po_number')) return 'That PO number is already taken — please refresh and try again.';
  if ((code === '23505' || l.includes('duplicate key')) && l.includes('po_vendors')) return 'A vendor with this name and phone already exists.';
  if (l.includes('chk_po_status')) return 'Invalid purchase order status. Refresh the app to get the latest version.';
  if (l.includes('chk_po_type')) return 'Invalid purchase order type — choose Fabric, Job Work, or Material.';
  if (l.includes('approved purchase orders cannot be edited')) return 'This purchase order is approved and can no longer be edited — cancel it and create a new one.';
  if (l.includes('fabric item needs a fabric code')) return 'Every fabric item needs a fabric code.';
  if (l.includes('for how many pcs is required')) return 'For how many pcs is required — a whole number above 0, or tick Lump sum.';
  if (l.includes('at least one item') || l.includes('item_name')) return 'Add at least one item with a name and quantity.';
  // Revise / cancel-an-item guards (amend_po, cancel_po_line) say what to do — show them verbatim, however long the item name.
  if (['already received', 'nothing left to cancel', 'last item on po', 'cannot be received', 'cannot be changed', 'has goods received',
    'can be revised', 'have an item cancelled', 'is already cancelled', 'edited, not revised', 'changed since you opened it', 'receipts stay as recorded',
    // Owner's rules of 27 Nov 2026 (po_check_vendor, cancel_po, the component on a fabric line).
    'is not in contacts', 'has no phone number', 'say why the order', 'say what it is for',
    // A rate entered or corrected while receiving (receive_po_items, receive_po_challan — 4 Dec 2026).
    'already has a rate', 'rate is too large', 'a rate was typed', 'rate cannot be negative',
    // Nothing is received without a rate (receive_po_items — owner, 27 Dec 2026).
    'enter its rate to receive it'].some(p => l.includes(p))) return msg;
  // Cash-challan guards raise human guidance (which bill, what to do first)
  // under code 23514 — show it verbatim rather than the generic text below.
  if (['sealed period', 'nothing was saved', 'same customer', 'void that return first', 'credit left', 'unpay it first', 'first, then void',
    'were credited', 'can credit at most', 'round up by less', 'left to return', 'source challan charged', 'between sale and return',
    'customer cannot be changed', 'not on the source invoice', 'part of a signed cash handover'].some(p => l.includes(p))) return msg;
  if (l.includes('ready stock cannot be more than qc has passed')) return msg; // Flow: the database's own sentence says the two numbers
  // Flow's ready-stock guard already says it in plain words, with the two numbers.
  if (l.includes('ready stock cannot be more than qc has passed')) return msg;
  // Flow's guards on starting / finishing a pipeline and on a QC receipt say it themselves, with the names and numbers.
  if (l.includes('the pipeline cannot ') || l.includes('qc cannot take') || l.includes('this step cannot be marked done') || l.includes('a purchase order is where a pipeline starts')
    || l.includes('this step cannot have more done') || l.includes('the cards cannot say more is done')) return msg;
  // Jobwork: fabric of a PO line beyond what arrived (save_jobwork_order) — the sentence names the fabric, the PO, the jobs holding it and what is left.
  if (l.includes('is already on other jobs') || l.includes(' came on po #') || l.includes('has arrived on po #')) return msg;
  // Jobwork: an embroidery receipt beyond what was given to make (add_jobwork_entry), an edit below what came back
  // (save_jobwork_order), and an entry whose delete would leave impossible numbers (jobwork_entry_delete_check) —
  // each sentence names the thing, the numbers and what to do first.
  if (l.includes(' still to come — ') || l.includes(' already came back') || l.includes('this receipt cannot be deleted')
    || l.includes('this send-out cannot be deleted')) return msg;
  // Jobwork and PO locks (owner, 21 Dec 2026): a PO a job uses or goods came on, a reopen whose fabric is taken,
  // Send out's limits, the material once it went out, and a payment someone recorded meanwhile.
  if (['it cannot be cancelled', 'its receipts cannot be removed', 'cannot be reopened:', 'is left to send', 'already went out',
    'hands over all the material', 'has no quantity on the job', 'it cannot be changed', 'was just recorded on jw #'].some(p => l.includes(p))) return msg;
  // Contacts (owner, 21 Dec 2026): a used contact keeps everything but its name, phone and Active switch
  // (contact_lock_used), and a PO or job names only someone saved in Contacts (contact_link).
  if ((l.includes(' is used on ') && l.includes('— only its name')) || l.includes('is not in contacts — add the')) return msg;
  // A lump-sum PO has no piece count (po_pieces_or_lump_sum — owner, 27 Dec 2026): the rule's name, in our words.
  if (l.includes('po_pieces_or_lump_sum')) return 'A lump-sum order has no piece count — clear "For how many pcs" or switch off Lump sum.';
  // Inventory lines (29 Dec 2026): 1 to 9,999 pieces; moving pieces off a line says what is allowed.
  if (l.includes('inventory_items_quantity_range')) return 'Qty must be a whole number from 1 to 9,999.';
  if (['pieces on this line can be moved', 'cannot be paired with itself', 'inventory line no longer exists'].some(p => l.includes(p))) return msg;
  if (code === '23514' || l.includes('check constraint')) return 'One of the values is outside the allowed range.';
  if (code === '23502' || l.includes('not null')) return 'A required field is missing.';

  // Permissions / RLS
  if (l.includes('only admins can change module_access')) return 'Only admins can change user permissions.';
  if (code === '42501' || l.includes('permission denied') || l.includes('rls') || l.includes('row-level security')) {
    return 'You don\'t have permission to do that. Ask an admin if you need access.';
  }
  if (code === 'PGRST301' || l.includes('jwt') && l.includes('expired')) return 'Your session expired. Please sign in again.';

  // Auth (Supabase gotrue) — the raw strings are not for staff: "User is
  // banned", "Auth session missing!", "For security purposes…".
  if (l.includes('invalid login')) return 'Incorrect email or password. Please try again.';
  if (l.includes('email not confirmed')) return 'Email not confirmed. Ask your admin to re-invite you.';
  if (l.includes('security purposes')) return 'Please wait a minute before requesting another reset email.';
  if (l.includes('rate limit') || l.includes('too many') || l.includes('over_request')) return 'Too many attempts. Wait a minute and try again.';
  if (l.includes('user already registered')) return 'This email is already registered.';
  if (l.includes('user is banned') || l.includes('user_banned')) return 'This account is suspended — contact your admin.';
  if (l.includes('unable to validate email') || l.includes('invalid email')) return 'That doesn’t look like a valid email address.';
  if (l.includes('same_password') || l.includes('different from the old')) return 'Choose a password you haven’t used before.';
  if (l.includes('auth session missing') || l.includes('otp_expired') || l.includes('token has expired or is invalid')) return 'This link has expired or was already used — request a new one from "Forgot password?".';
  if (l.includes('refresh token')) return 'Your session expired. Please sign in again.';

  // Network ("Load failed" is Safari's wording)
  if (l.includes('failed to fetch') || l.includes('load failed') || l.includes('network') || l.includes('econnrefused') || l.includes('retryable')) {
    return 'Network error. Check your connection and try again.';
  }
  if (l.includes('timeout') || l.includes('timed out')) return 'Request timed out. Please try again.';

  // Leave reasonable messages alone, otherwise fall back
  if (msg.length < 80 && !/[{<]/.test(msg)) return msg;
  return fallback;
}
