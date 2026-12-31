# Pending work

Everything still to do, for both divisions, in one place. One entry per
item: what it is, why it waits, and what happens next. When an item is
done (built, merged, deployed and checked, or done or decided by the
owner), its entry is deleted in the same change. The rules are in
`CLAUDE.md` → "Pending work — TASK.md".

Last checked: 27 Dec 2026.

## SuratMandi store — before it opens

Checked on 19 and 20 Nov 2026: every page, every button and the product
data. The store is still behind its password page with no orders, so no
shopper has seen any of this. The theme is also kept in the private
`suratmandi-theme` repository on GitHub; Claude changes it through Shopify.

### Your answers (Claude does the rest the same day)

- **Theme repository.** Since 20 Nov the live theme is the one named
  `suratmandi-theme/staging` (it holds the new version: real categories and
  price bands, your answers of 20 Nov, no sample content). Whoever works in
  the `suratmandi-theme` repository must work on its `staging` branch, or
  bring `staging` into `main` and publish `main` again; an upload to `main`
  alone no longer reaches the live store.
- **S2 · The rest of the contact and legal details.** The name and the
  WhatsApp number are in. Still missing, and hidden on the site until you
  give them: support email, short address, support hours, registered
  address (Shopify holds two different street addresses: say which),
  GSTIN, and the grievance officer's name and email.
- **S6 · Policies copied from ethnicvilla.com.** You asked for this on
  20 Nov. Claude could not open that website (this workspace's network
  list does not allow it), so on 21 Nov Claude gave you a prompt for
  another AI that can browse: it writes the shipping, exchange and
  returns, terms, privacy and contact policies in Shopify, with
  ethnicvilla.com only as a model. Paste its report to Claude, who then
  makes the site's promises ("7-day exchange" on every page and in about
  300 listings) say the same. Until then those three footer links open
  "page not found".
- **S9 · Offers FLAT150, FIRST10, SET5 and PREPAID.** They showed on every
  product and in the cart with "Tap to apply", but the store has no
  discounts. Claude switched them off on 20 Nov. Say which are real; Claude
  creates the discounts and shows only those. (Money off for paying online
  needs an app.)
- **S10 · Wholesale and the bulk price.** Nothing lowers a price at 4
  pieces today: no product has a bulk price, the store has no discount, and
  checkout charges the normal price. Yet the site says "prices drop
  automatically at 4 pieces of the same design" (home page and FAQ) and
  "every design gets cheaper at 4+ pieces" (home and every category page),
  plus "GST invoice in your business name", "plain packing", "dispatch in 24
  hours" and "we reply within 2 working hours". Pick one: (a) any 4 pieces
  in the cart get X% off: Shopify's own free discount, works today; (b) 4 or
  more of one design, sizes mixed, at a bulk price per design: needs a paid
  volume-discount app, and Playbook then fills that price (each colour is
  its own product, so colours do not add up); (c) a private code for
  resellers (for example BULK10) that your team sends on WhatsApp: free,
  works today; (d) bulk rates only on WhatsApp: Claude changes the words to
  "ask on WhatsApp for the bulk rate". Until you choose, the words stay as
  they are.
- **S11 · Telegram and WhatsApp channels for shoppers.** The site invited
  them to "new designs daily at 11 am" with no link; the saved version
  hides it. Give the links if the channels exist.
- **S12 · GST line on product pages.** They print "Inclusive of all taxes
  (18% GST)" above ₹2,500 and "(5% GST)" up to ₹2,500, worked out from the
  price alone. Confirm with your accountant, or Claude prints only
  "Inclusive of all taxes". Also ask whether GST applies to the ₹70
  delivery charge: Shopify adds none to it today.
- **S13 · Size guide.** The page shows sample numbers in brackets. Give real
  bust, waist and hip per size, or say that sizes differ by supplier. (See
  also "Sizes: with or without inches" further down.)
- **S14 · About page.** It reads "[Write your factory story here.]". Give
  the story, a photo and real numbers, or Claude hides the page. On the
  live theme the two unfinished blocks under it are hidden ("[Write your
  factory story…]" and "[0] [real number]"); the page's own line still
  shows.
- **S15 · Kids Wear and Men's Kurta.** Both category pages exist and are
  empty (the saved version leaves them out of the category list). Selling
  these at launch? If not, Claude hides them until the first product
  arrives.
- **S16 · Small choices.** Product pages show the supplier's design code as
  "SKU" (keep or hide?). The name is written three ways (SuratMandi,
  suratmandi, Surat Mandi). The footer says "Powered by Shopify" and the
  stamp says "EST. SURAT".

### Only you can do

The settings prompt Claude gave you on 21 Nov lets another AI do most of
these with you in the Shopify admin. Paste its report to Claude.

- **New e-commerce rules from 1 Jan 2027** (the government's change of
  9 Sep 2026). Every online shop must take part in the National Consumer
  Helpline's "convergence" programme, and a price cut must show the
  lowest price of the 30 days before (see Q5). Ask your lawyer what
  SuratMandi needs; Claude changes the site to match.
- **Payments and one test order.** Nobody has opened the checkout yet.
  Shopify → Settings → Payments: the gateway must be live (not in test, KYC
  done) and Cash on Delivery set as you want. Settings → Checkout: make the
  phone number required (couriers need it). Then, on your phone, place one
  prepaid and one COD order from the menu to the "thank you" page, and tell
  Claude: it reads the order's delivery charge, tax and GSTIN, and the
  emails the shopper gets.
- **Free delivery for prepaid orders only.** Shopify now charges ₹70
  ("Standard delivery"; it was still ₹379 on 20 Nov) and offers "Free
  delivery (prepaid orders only)" on orders of ₹5,000 and above. Shopify
  itself cannot stop a shopper from picking the free rate and then paying
  cash. Install a payment-rules app from the Shopify App Store (search
  "hide payment methods") and set: hide Cash on Delivery when the free
  delivery rate is chosen. Tell Claude when it is in.
- **Filters.** Category pages offer only Availability and Price, because
  Shopify sets filters only in its free "Search & Discovery" app (no other
  way). Install it from the Shopify App Store, then in the app: Filters →
  Add filter, in this order: Product Type, Colour, Size, Price, Fabric,
  Availability (Product Type, Colour and Fabric are product fields Playbook
  fills; pick those, not Shopify's own "Product type"). In Colour, group
  look-alike names (Wine with Maroon) so the list stays short. Work and
  Occasion come later (see "Work and Occasion as filters" below). The filter panel is
  ready for them since 20 Nov (long lists show 8 and "Show more"). Tell
  Claude when it is in; Claude checks it on a phone.
- **Reviews.** The saved version shows no reviews (the samples are
  removed). Install a reviews app after the first orders.
- **Courier and tracking.** No courier is chosen: get its list of pincodes
  (prepaid and COD) and its rates. "Track order" is only a sign-in button
  until a courier app sends tracking.
- **A mailbox on your domain.** Store emails are sent from a personal Gmail
  address, and the privacy policy names it.
- **₹ sign.** Prices print "Rs." beside the theme's "₹". Shopify → Settings
  → General → Store currency → Change formatting.
- **Logo, tab icon, share picture and the home page's search text.**
  Settings → Brand, and Online Store → Preferences. Claude can write the
  text.
- **Opening-day email.** The password page promises one to everyone who
  leaves an email there.
- **Remove the password page** last, when the entries above are settled.

### Claude fixes next on the store (no answer needed)

- **Cart.** A GSTIN typed in the cart is wiped by any cart change. A code
  that does not exist is shown as "saved". A double tap on the bin can
  remove two items, and on "+ Add" can add two.
- **Weak connection.** A size change that fails keeps the earlier size in
  the cart, and most failed taps show no message.
- **Choosing a size.** The first size is picked for the shopper, and "+ Add"
  on a card puts a one-size product straight into the cart. Cards print odd
  size text ("38–38", "Free Size–Free Size").
- **Empty and odd pages.** An empty category says "No designs match these
  filters". The all-products page is headed "Products" and sorted A to Z.
  The blog shows a bare heading. A wishlist of removed designs is blank.
- **Product page.** The path at the top says "All designs" for every
  product; it should name the product's own category.
- **Enquiry form.** It can be sent with "[name]" and "[city]" unfilled, and
  its smallest quantity is 20.
- **Small bugs.** Clearing the search box leaves an empty list. The cart
  icon on the cart page opens the cart over itself. The home banner may not
  swipe on phones. Dispatch dates come out a day early on Sunday mornings
  (matters only if products get their own dispatch day).
- **Policy pages** have no spacing; phone and email are not tappable (after
  S2).
- **Details on the product page** lack Colour, Type and "In the set",
  though Playbook sends them.
- **Category pages** have no description, picture or search text.
- **Still to check.** Product photos for a supplier's logo, watermark or
  phone number; page speed; how the site reads for weak eyesight; what
  search engines will list on opening day; tablet screens. The phone menu,
  cart and filter panels were read from the code, never tapped: your test
  order covers them.

## Playbook → SuratMandi: gaps to fill

What Playbook does not send to the store, or does not keep right once a
product is live (checked against the code and all 504 store products,
19 and 20 Nov 2026).

### Claude builds next (no answer needed)

- **Another website's word in Product Type.** 37 products show "WOMEN
  FASHION". Next: a real type or nothing.
- **Work and Occasion as filters.** They reach the store as one line
  ("Digital Print, Lace, Khatli Work"), so a store filter would list every
  combination (52 for Work, 97 for Occasion) instead of 8 works and 12
  occasions. Next: send them as lists, then add the two filters.
- **Titles.** They use the category name ("…Suits & Dresses"), stack
  occasion words, and different designs can share one title. Next: see
  "Suits & Dresses" under follow-ups.
- **Care, "in the set" and net quantity.** The product page has places for
  them; Playbook writes the facts but does not send these fields.
- **Pre-draped sarees filed under Saree** (7 products), so Pre-Stitched
  Saree shows only 5. Change their category in Playbook and the store
  moves them by itself.
- **Work and Occasion go as one line of text** ("Festival, Wedding"), so
  they cannot be filters. The store's own two fields are text fields.
  Next: Claude makes them list fields; Playbook then sends lists by itself.
- **Tags.** Raw supplier words reach the store (spelling twins, mill names,
  sentence-long tags), and the limit of 8 tags can cut an occasion.
- **Leftovers.** From 20 Nov a value removed in Playbook is taken off the
  store too, for every field Playbook has sent since then. What was left
  behind earlier stays: an old value or "set contents" removed before that
  day. Still open: when every question of a listing is removed, the old
  questions stay on the store (removing some of them works).
- **Collections.** A new category gets its collection when "Set up on
  Shopify" is tapped again, or when a product already on the store moves
  into it. Collections get no description or picture, an empty one stays
  public, and no menu link is added. Next: Playbook also keeps each
  collection's lowest price for the "from ₹…" labels.
- **No SKU without a design code.** Such a product goes out with no SKU and
  no barcode, so an order names neither the vendor nor the design.
- **Photos.** The AI describes the first 8 photos; the rest get the stand-in
  text "<title> - view 9", and a photo added later gets none. A listing can
  also carry photos of another colour.
- **Weight.** 23 products weigh 0. Next: a usual weight per category when
  the source gives none.
- **Edits made in Shopify are not noticed.** The next send replaces the
  title, description, prices and sizes typed there, and the product type
  and Playbook's own tags and fields follow Playbook by themselves (tags
  typed in Shopify stay). Next: a nightly check that says what differs.
- **A live listing whose re-send fails is written again by the AI** the
  next time its product is checked, which costs money and changes its
  text. Next: it is sent again as it is.
- **Shopify's own "category" box** (not the collection) is filled when a
  product is first sent and does not follow a later category change.
- **A renamed collection keeps the rule for its old name.** If that old
  name is used again for another category later, its products also show in
  the renamed collection. Next: the old rule is taken off once no product
  on the store has the old name.
- **A new collection that Shopify would not show** (made, but the Online
  Store step failed) stays hidden and nothing says so. Next: the step is
  tried again and the listing says why.
- **A product Shopify keeps refusing** (its category, tags or fields) is
  tried again every 5 minutes for as long as it takes; its listing says
  why. Next: after the third refusal it waits an hour between tries.
- **Messages while automation is paused.** "Send tags and fields again"
  says the products wait for automation, but the product page, the Tags
  page and Bulk changes still say "within a few minutes" while it is
  paused. Next: they say it waits too.
- **AI tags before approval.** On a "Review first" website, the extra tags
  of a rewrite that still waits for your approval can reach the store with
  the next tag update. Next: they wait for the approval too.
- **Listing promises.** About 500 search descriptions say "Ships in 5 to 7
  days"; your answer of 20 Nov is "Delivery within 5 to 7 days". Next:
  Claude changes the store profile line and those descriptions. About 300
  say "exchange within 7 days": they wait for the policies (S6). Some say
  "stitched to measure", "Swarovski" or "100% pure": from the suppliers'
  text, checked when the listings are next written.

### Needs your decision first

- **Sizes: with or without inches.** From 20 Nov every size is written one
  way: the letter in capitals ("M"), with the inches in brackets when the
  supplier gave them ("M (38)"), a plain number when only inches were given
  ("38"), or "Free Size". Playbook never adds inches a supplier did not
  give, so "M" (about 120 products) and "M (38)" (about 135) both stay.
  Say "letters only" to drop the inches everywhere, or give your own chart
  (XS 34 … XXL 44?) and say every M should read "M (38)".
- **Stock.** No stock numbers are sent. A product marked In stock shows 0
  on the store and keeps selling in every size; Out of stock makes every
  size "Sold out". One switch covers all sizes, and orders never reach
  Playbook, so it does not know what sold. Decide: is everything bought
  after the order comes, or do you hold stock per size?
- **Dispatch on each product** (today one line for all: "Delivery within 5
  to 7 days"), and **bulk price and full sets** (after S10): the theme has
  places for them, and Playbook sends none.
- **Generic name and country of origin.** Each product's legal details
  print the category as its generic name and "India" as its country: the
  theme's own stand-ins, the same on every product. Say if that is right
  for all, or Playbook should send them per product. (HSN is under
  "later".)
- **Where products are sold.** Only the Online Store. Say if the Shop app,
  Google or Instagram should get them too.
- **Supplier tag.** Once vendor short names are entered, every listing,
  also the ones already on the store, gets a public tag such as
  "Vendor_KB" within minutes, and each loses one other tag (they are at the
  limit of 8). Keep it or drop it? Answer this before entering the names
  (below).

## Playbook — decisions the owner still has to make

Most come from the launch research report sent on 13 Nov 2026 (questions
Q1 to Q20; the report itself is not in this repository). Each entry gives
the recommendation; once decided, Claude builds it.

The entries before Q3 are small ones about tags and photos (most from the
tags research report of 13 Nov, "Scrape mapping to Playbook taxonomy").

- **Deleted designs come back on the next website import.** The 271 designs
  deleted on 3–4 Dec (32 series) came from supplier websites. "Import from
  website" only skips what is still in Playbook, so a repeat import of
  those sites would add them again. Say yes and the import will also leave
  out anything that was deleted.
- **121 products wait for a category** ("Missing: Category"): Anarkali 96,
  Kurta Set 23, Gown 1, Indo-Western 1 — categories taken off the list.
  Settings → Tags → Categories → **Waiting for a category**: tap each and
  move its products (Anarkali and Kurta Set → Salwar Suit). Link Product
  Type to Salwar Suit first, so the rules and the AI choose Anarkali or
  Kurta Set for them there.
- **Product Type: check each category's types.** It is "only if it fits"
  now (18 Nov): the AI gives a type only when one truly fits, else the
  product goes out without one. Lehenga has just 3 types (Bridal Lehenga,
  South Indian Lehenga, Crop Top & Skirt), so most lehengas get none. Add
  the kinds you sell under Settings → Tags → Product Type if you want them.
- **Two colours ("Pink and White"):** Multicolour, or the main colour?
  Colour takes one value.
- **Wrong "also known as" words left by the old word rules:** Back → Black,
  Brunches → Art Silk, Light Volume → Blue, Koti → Khatli Work, Choli Set / Koti
  Set → Dhoti Set, Printed Saree → Pant Saree, Straight pants → Straight
  Suit, Teal/Pearl Blouse → Khatli Work, Heavy Zari/Zari Line → Stone Work.
  New words no longer use those near-spelling matches. Say yes and these
  are taken off and the products tagged again.
- **Photo previews are over the monthly free quota.** Supabase "Storage
  Image Transformations" shows 125 of 100 for this billing month. Choose:
  switch the spend cap off in Supabase (about $5 for each extra 1,000
  photos), or let Claude build stored thumbnails so previews stop using the
  paid resizer. Until then a preview can show the full-size photo instead.
- **Q3 · Alerts.** When something breaks and nobody is looking, where does
  the message go? Recommended: a morning summary, plus an instant Telegram
  message when work is stuck for 15 minutes, when Failed or Needs review
  passes a number you set, when Shopify refuses a store's key, or when no
  Telegram post arrives after a crawl night. (The dashboard warnings and the
  ₹500 daily AI limit are already built.)
- **Q4 · Who may start large actions.** Today any staff member can import
  up to 5,000 products, send or re-price a whole website, send its tags
  and fields again, retry everything and read everything again. Recommended: admins and managers only.
- **Q5 · The crossed-out "was" price.** Each website can now show one % or
  a random % per product (13 Nov). Recommended: use it only for the true
  MRP, or leave it off, and keep a log of price changes (new rules from
  1 Jan 2027). On SuratMandi the theme prints it as "MRP" with a "% OFF"
  label on every product, on the home page ("Up to 44% off MRP") and in the
  legal details.
- **Q7 · A vendor posts a product again.** Today the earlier product gets
  its stock back and the new post waits in Needs info as a copy.
  Recommended: update the existing product automatically on a clear match
  (same vendor, same design code, at least one matching photo, colour not
  different); ask once with one tap when unclear.
- **Q8 · A repeat post with a new rate.** Recommended: apply it
  automatically within a band you choose (10% to start) and re-price the
  live listings; one tap for a bigger change.
- **Q9 · A re-post after a permanent stock-out.** Today a new product is
  made. Recommended: bring the old product back (same page and address).
- **Q14 · One post showing several colours.** Today it becomes one
  product. Recommended: one product per colour when the post names its
  colours; decide after the first week of real Telegram posts.
- **Q17 · Archiving a product.** Today its listings stay on sale.
  Recommended: archiving also takes its listings off the stores, as Remove
  from site does.
- **Q19 · Colours of one design on the store.** Recommended for later:
  link them with colour swatches by design code (Shopify's built-in way is
  for Plus stores only).
- **Q20 · Public repository.** It has to stay public while the server
  functions load their code from GitHub. Making it private first needs
  another way to deploy them; say if you want that.
- **Playbook AI models: still Sonnet 5.5 and Opus 5.5.** DailyWork's AI
  settings moved to Sonnet 5.6 and Opus 5.6 on 28 Dec 2026. Playbook's
  model choices (and its tag file, which uses Sonnet 5.5) were left as
  they are, because Playbook changes need a "Playbook:" request. Say
  "Playbook: update the models" and Claude moves them the same way.

## Playbook — follow-ups Claude builds next

Found in the overnight check of 19 Nov; built in the next Playbook change.

- **"Suits & Dresses" reads badly in listings.** The search phrase uses
  the category's name, so titles say "Purple Georgette Suits & Dresses…"
  and descriptions "This Maroon Suits & Dresses set…". Next: the product's
  Product Type (Gown, Anarkali…) when it has one, else a plain word for the
  category. Also: one occasion word in a title at most, and no two
  designs with the same title.
- **4 SuratMandi listings held for "copied wording" that is only the
  product's facts** ("pure micro cotton full lining with canvas belt
  attached"). Next: words that are the product's own facts no longer count
  as copied, and the 4 are written again. Until then they wait in Needs
  review; Approve them if they read well.

## Playbook — things only the owner can do

- **Delete the old `program-voice-notes` storage bucket.** Supabase →
  Storage: it still holds 2 files that nothing uses (security check, 13 Nov).
- **Enter the vendor's short names.** Playbook → Vendors → Kashtbhanjan:
  add **KB** and **NKB**. Repeat posts and stock notices are matched by them;
  the list is empty today. First answer "Supplier tag" above: once the
  names are in, the 134 products of this vendor on SuratMandi get a public
  "Vendor_KB" tag within minutes.
- **Set up Telegram.** Link the staff group (the bot must be an admin),
  then Kashtbhanjan's channel (it needs a public name). Run the nightly
  crawler from a separate, long-established staff account, not your own
  number (Q11), and install crawler 1.2.0 on that computer. Recommended
  start: no old posts for this vendor (Q12) and one check a night (Q13).
- **When Telegram products start (Q1, Q18).** SuratMandi is connected and
  on Live. Put it on "Review first" for the first week of Telegram
  products, and check the first Telegram product and the first stock notice
  by hand.
- **Before the first paid order (Q2, Q6).** Written permission to use the
  suppliers' photos, and tax settings for the two GST rates on stitched
  garments (5% up to ₹2,500 a piece, 18% above). Settle these with your
  accountant and lawyer. The seller's details and the policy pages are S2
  and S6 above.

## Playbook — later (owner said not now)

- **HSN codes on products** ("HSN code will set later", 12 Nov).
- **Photo pipeline that changes backgrounds and faces** before photos go to
  the stores ("Currently just leave google flow pipeline", 12 Nov).

## DailyWork

- **Suggestion list in small pop-ups on iPhone (your yes).** Since 31 Dec
  the list opens below the box in forms that scroll (Jobwork, purchase
  orders and the like). In a small pop-up that does not scroll, such as
  the Costing supplier box, the keyboard covers the space under the box,
  so the list still opens above it, as before. Fix: lift such pop-ups
  above the keyboard. Waits for your yes.

- **Face ID on the office PC: a password manager is in the way (your
  decision).** Your 3 set-up tries on 30 Dec (3:52–3:57 PM) each logged
  that a password manager extension in Chrome (Bitwarden, 1Password or
  similar) has taken over the browser's passkey calls; no window came up
  in 45 seconds. Two ways out: you turn off that password manager's
  passkey option for DailyOffice, or Claude makes Face ID ask Windows
  Hello directly, past the extension. Waits for you to pick one.

- **Face ID lock is per browser tab (follow-up, no answer needed).** With
  Face ID on and two DailyOffice tabs open on one computer, the lock (Sign
  out, or 30 minutes of no use) closes only the tab it happens in; the
  other stays open until it is reloaded, and each tab counts its own 30
  minutes. Next: make all tabs lock and unlock together. Waits only
  because the 30 Dec Face ID fixes came first.

- **Inventory: a "Move pieces" button? (your decision).** Since 29 Dec
  each inventory line has a Qty. Using a spare part or pairing completes
  one piece of a line and moves it to its own line by itself. To mark,
  say, 1 of 3 pieces completed by hand, today you lower the line's Qty to
  2 and add a new line of 1. A "Move pieces" button could do that in one
  tap (the database part already exists). Say yes if you want it.

- **Flow on the floor: built (8 Dec). What you do to start.**
  Tailor, cutting master, QC and ready stock each have their own phone
  screen, as drawn. The pipeline screens work as before. To start:
  1. Flow → Floor setup → Flow people: add each tailor, the cutting
     master, QC and ready stock, each with their phone number and a
     4-digit PIN. Tell each person their PIN.
  2. On any phone they open the app, tap "Floor login" and type their
     number and PIN. They see only Flow, and only their own part. The
     phone has no account in the app: it can open nothing else.
  3. Make a pipeline as usual. Every pipeline starts with a purchase
     order step (a blank canvas opens with one; the only one cannot be
     removed, and nothing can be joined before it). Link its purchase
     order and job work steps to their orders, and start it (it will not
     start while one of them is unlinked). On the Stitching step, pick
     each tailor on his cards. The list shows the tailors in Flow people; a name cannot be
     typed. With one cutting master in Flow people, cutting cards take
     his name by themselves; with more, you pick.
     Cutting, QC and ready stock then show it by themselves.
     A linked purchase order or job work step shows its order's vendor
     by itself. Before it is linked, you pick from the contacts that
     have an order for that design. No name is typed.
  Wrong PINs: from the third wrong try the number has to wait, longer
  each time. After ten in a row it is blocked until you set a new PIN
  (Floor setup → Flow people → Sign-in). A new PIN signs that number out
  on every phone. One number can be signed in on five phones; a sixth
  signs the oldest one out.
  Floor setup also holds the work order and "which pieces get work"
  (a new pipeline opens with its cards from these rules). Once cutting
  starts on a pipeline its place in the order is fixed; you can move
  only the ones not yet started.
  What sets itself (9 Dec): a step's Done and status follow the floor's
  entries (cut, QC, ready stock). A purchase order or job work step
  follows its order: Done once it is received, In progress until then.
  Nobody types those. Steps follow the arrows: a step is not Done
  before the steps joined before it are (with nothing joined before it,
  it waits for the purchase orders). Marking it by hand is refused, and
  a step whose count is complete waits as In progress and turns Done by
  itself when they are. A count cannot pass what came before it: QC
  cannot take more of a piece from the tailors than is cut, and a typed
  number cannot be higher than the step before. A step marked Stuck
  goes back to In progress by itself when work is entered on it again.
  Start and Mark done stay your tap:
  Mark done is refused until every planned set is in ready stock (or has passed QC,
  when the pipeline has no ready stock step). A pipeline has one due
  date; its steps have none.
- **Flow on the floor: built as drawn, say yes or change each.**
  1. Sign-in: phone number and a 4-digit PIN (your decision, 8 Dec). You
     or a manager set the PIN, and a person cannot change their own. Say
     if they should be able to, or if the PIN should be longer. A floor
     phone stays signed in until Log out (the office app locks after 30
     minutes). Say if it should lock by itself too.
  2. A piece with no work (blouse and dupatta of a semi-stitched lehenga):
     QC still counts it when it comes from the store, so a set is never
     called full with a piece missing.
  3. Cutting: any number is saved. Above the plan the cutting master is
     warned before saving, and you see a yellow line on the Cutting step.
     Keep that, or stop numbers above the plan.
  4. A tailor's pieces that can never be finished (damaged, lost): you
     lower the number on his card, or move it to another tailor. His next
     job stays locked until then, also when he has marked the job Stuck.
     (The cutting master's stuck job moves to the back, so he can cut the
     next design.) Say if a stuck tailor should be let through too.
  5. Ready stock screens: English as drawn, or Hindi like the other three.
  6. QC's count fills the tailor's card by itself, and QC cannot take more
     than the card says. A number typed on such a card on the pipeline
     screen goes back to QC's count. To correct it, remove the wrong
     receipt on the QC step (for cutting: the wrong cut entry on the
     Cutting step).
  7. A tailor and the cutting master can mark their step Stuck. You get a
     notice in the bell. It clears by itself when the same person enters
     work on that step again (a cut he made, pieces he handed in to QC);
     another person's entry does not clear it. A step you marked Stuck
     clears on any entry.
  8. QC and ready stock screens have no Files and no Stuck button.
     Purchase, job work, packing and other steps stay with you. Say if a
     packing person needs a screen too.
  9. A wrong entry: the person tells you by word of mouth. Or a "Wrong?
     Tell admin" button that marks the entry for you in the app.
  10. To rename a Flow person: remove the name, add the new one, and
      pick it again on the cards (a card with the old name is marked
      "not listed" in yellow). Say if a Rename button is wanted.
  11. Jobs reach a tailor in the order their cutting started (your rule
      of 8 Dec); your Work order and due dates no longer change that. One
      case is left: a design that was cut earlier comes back late from job
      work, while he has given nothing to QC yet from the job on his
      screen. The earlier design then goes first. Say if the job on his
      screen should stay first.
  12. "Every set cleared" before Mark done is counted at Ready stock when
      the pipeline has that step, else at QC. Say if passed QC should be
      enough. If some sets will never be made, lower the pipeline's
      pieces first, or cancel it.
  13. Say if a pipeline should mark itself done when the last set
      reaches ready stock (today you tap Mark done).
  14. Picked, not typed (9 Dec): vendor and job worker, cutting master,
      tailor, QC and stock person, who gave pieces to QC, a set's pieces,
      and the size plan (one box per size; Pieces becomes their total).
      Still typed, because no list exists: who does a Packing or "Other"
      step. Say if packing people should go into Flow people too.
  15. A pipeline's SKU can still be one that is not in the SKU list. The
      box says "Not in the SKU list", but saves it. Sizes, pieces and
      orders then cannot fill themselves. Say if such a SKU should be
      refused.
  16. QC, "Given by" (office screen and QC phone): a tailor is offered
      only once he has a card for that piece on the Stitching step; on
      the phone, only for the job he is on. Otherwise the choices are the
      pipeline's job workers and Store. Say if QC should be able to pick
      any tailor in Flow people.
  17. Leaving a pipeline for another section (Minis, Home…): what is
      typed in a box is saved. An entry that has its own button and was
      not sent yet (a QC receipt before "+ Receive", a stock lot before
      "Add to ready stock") is lost, and the pipeline closes. Say if it
      should stay open as you left it.
  18. Steps follow the arrows (9 Dec, your choice). Say if any of these
      should change:
      a. A step with no count (Fusing, any "Other" step) holds the steps
         after it as In progress until someone marks it Done.
      b. QC is refused when it takes more of a piece from a tailor than
         the cutting has entered. The cutting master must enter his cuts
         first. Say if this should only warn.
      c. A purchase order shared by several designs stays open until all
         of it is received or you close it; the steps after it wait
         until then.
  19. A pipeline can still be marked done while its purchase order is
      open, once every set is in ready stock. Say if Mark done should
      wait for the purchase order too.
- **Jobwork: embroidery and challan number (16 Dec). Say if any of this
  should change.**
  1. Sub-components show when the type of job is Embroidery. Units are
     Pcs, Meter or Head; Head takes whole numbers like Pcs. Say if a
     head can be a part (like 2.5).
  2. A new embroidery job of a design fills in last time's
     sub-component names and notes by itself (17 Dec); unit, number and
     price are typed fresh. Say if the unit should load too.
  5. Sub-component price (17 Dec, compulsory) is per unit: per pc, m or
     head. Each row shows number × price and the list its total. The
     total is not tied to the job's rate per piece or its bill. Say if
     it should be. Prices show to admin and manager on the job page and
     on the "with rate, bill & payments" paper only, like the rate.
  6. Stitch rate (17 Dec) is typed per component on the costing sheet,
     as a plain ₹ figure, and only shown for checking. On an embroidery
     job, a sub-component shows it only when named like a costing
     component (Blouse, Lehenga); Kali or Sleeve see the list at the top.
     Say if it should be per 1,000 stitches, or matched another way.
     Since 19 Dec every change of a stitch rate is recorded when the sheet
     is saved, with date, time and who, and shows under the rate as a
     graph and a list. The rates of 19 Dec are each history's first entry.
  7. Receive (18 Dec) takes what came back of each sub-component, never
     more than was given to make. The job page, its timeline and the job
     papers (Share) show it. Say if the "Received on" report should list
     it too. Once some of a sub-component came back, an edit cannot
     rename it, take it off, change its unit or set it below what came
     back, and the job closes by itself only when every sub-component is
     back too (18 Dec).
  3. A fabric picked from the "Fabric POs" table is tied to its PO line
     (and to its TP when TPs were entered), so a TP is never given to two
     jobs.
  4. The challan / invoice number is asked on Receive only. On Send out
     it still goes in the note. Say if Send out needs its own box.
- **TPs (16 Dec): built on the normal Receive of a fabric order.**
  "Receive a challan" (several orders at once) cannot take TPs yet:
  changing its save makes the database ask you to approve. It is done
  in the same visit as the leftovers below. Until then, enter TPs by
  receiving each order on its own.
- **Myntra File Convertor (17 Dec): two things to confirm.**
  1. order_line_id, sku_code and return_id are empty in PG FORWARD and
     PG REVERSE: Myntra's new file does not have them. Say if you need
     them; they would have to come from another Myntra report.
  2. seller_product_amount is the invoice value (taxable + GST). Your
     note said postpaid + prepaid; that is a paisa off your old June
     files on 220 orders (2956 against 2955.99). The invoice value
     matches every order. Say if you want postpaid + prepaid instead.

- **Cash Challan Bulk Pay: an amount larger than the ticked bills —
  later (owner said not now, 17 Dec).** It can still be saved: the app
  warns "₹30 more than expected", but only what the ticked bills need is
  recorded and the extra is lost from the Cash Book. Until it refuses,
  tick more bills whenever that yellow line shows. Say when to build it.
- **Two scheduled tasks need Supabase added on their own page.** Neither
  has a connector, so each run stops without reading anything (checked
  26 Dec). A task made again by Claude gets no connector either, so only
  you can add it, under connectors on each task's page:
  1. "Widget: Embroidery out" (the iPhone widget):
     claude.ai/code/routines/trig_01VSreVpgQpwDAB9n6LYivmD. Claude put
     fresh numbers on the widget by hand on 26 Dec; they stay at that day
     until then.
  2. "Problem reports check" (staff problem reports):
     claude.ai/code/routines/trig_01LsY4rpNqUHjKvyXbwkzK1U. Until then
     new reports are not checked.
- **Jobwork and PO check (16 Dec): what is still open.**
  1. The Jobworker and Type of job filter lists read the newest 2,000
     jobs (72 today). Fine for years; to widen when it gets close.
  2. The jobworker statement (Share → all open jobs) loads each job one
     by one, slow past about 50 jobs. To speed up when it gets close.
  3. Fabric from a PO: a job that is still open keeps the full amount it
     lists, even if less went out. If a job will not need all of it,
     lower the amount on that job so the rest can go to another job.
- **Flow: old database leftovers to remove.** Three unused save functions
  of the first version, and what is left of the first floor login (a role
  name and one file rule; nothing uses them). Removing them makes the
  database ask you to approve. Tell Claude when you are at the screen and
  it is done in a minute. The same visit adds one small thing that needs
  the same approval: Flow noticing at once when a job work entry is
  removed (today that step catches up when the pipeline is next opened),
  and the database itself refusing to take a pipeline's only purchase
  order step away (today the screen refuses it). Also the two old
  inventory rules that still name the dry clean status (a newer rule
  already refuses it, so nothing can be saved with it), and an old
  summary view nothing uses that still has a dry clean count, and the
  old 8-box and 9-box versions of the jobwork receive save (renamed and
  switched off on 16 and 18 Dec). And two Contacts checks (21 Dec): the
  database itself refusing to remove a jobworker that jobs use (today the
  Contacts screen refuses it), and a new name also reaching closed jobs
  (today open jobs only; the jobworker's statement already shows the new
  name).
- **Home: "Needs attention" (9 Dec). Two things to decide.**
  Home now shows overdue payments, Flow steps stuck, purchase orders
  late and job work late. Dry clean and pending handovers are gone from
  it (handovers stay in Cash Challan).
  1. Job work counts as late only past its "Expected back" date, as on
     the Jobwork screen. No job out today has that date, so the card
     says how many are out with no date and the longest wait. Say after
     how many days a job with no date should count as late (purchase
     orders use 5).
  2. Purchase orders due today are not shown, only late ones. Say if
     they should be.
  Small one Claude tidies with the next Home change: three empty fields
  the database still sends for screens left open on the old version.
- **Raise POs (Product Costing): the same fabric at two rates stays two
  lines.** Since 27 Dec the PO form's "From Costing Module" card offers one
  line when two parts use the same fabric name and code (Lehenga + Blouse),
  even when the sheet gives them different rates: it takes the rate of the
  part that uses the most and flags the other rate. Raise POs still keeps
  such parts as separate lines when the rates differ. Say if it should
  combine them the same way.
- **"Costing Module" wording outside Purchase Orders.** The PO screens now
  say "Costing Module" (27 Dec). The Jobwork embroidery form ("Stitch rate ·
  costing sheet"), its component box and the Price Projector still say
  "costing sheet". Say if those should change too.
- **Purchase orders: the last-3-rates graph is on "Receive" only.** It
  shows under each line when you receive one order. "Receive a challan"
  (several orders at once) shows only the last rate with its "Use ₹…"
  button (27 Dec), not the graph. Say if it should.
- **A light tap on every DailyWork button, and three quick pulses on an
  error (27 Dec): not yet felt on a real iPhone.** Android phones buzz
  through the standard way. An iPhone has no standard way for a web app, so
  it uses the system switch's tick (three ticks for an error), which works
  from iOS 18 and could not be felt in a test here. Tell Claude if a press
  on an iPhone with iOS 18 or newer gives no tap. The error pulses come with
  every error message, and with a red error box that appears right after a
  tap. Two screens are left out because their files are too large to change
  for this (Cash Book and the Spare Parts list): their red boxes give no
  error pulses, though their error messages do.
- **"Couldn't load this page" on an iPhone: fixed again (17 Dec), not yet
  seen working on a real iPhone.** On 16 Dec an iPhone opened Jobwork 51
  seconds after an update went live; the new version's files were not
  there yet and the app gave up after three reloads in two seconds. Now
  it checks the page's own file first: right after an update it shows
  "Opening the new version…" and opens the page by itself once the file
  is there (up to 3 minutes). Tested on a computer only. If you see
  "Couldn't load this page" again, tell me: Settings → Error Logs says
  what the app tried. Press Clear there once, so only new entries show.
- **Staff accounts can read more than their screens show.** The module
  switches in Settings → Users hide screens. The lists behind many of
  them (inventory, brand tags, tasks, activity and more) can still be read
  by any signed-in account with some technical skill. Floor phones are not
  affected: they have no account. Say if this should be closed. It is a
  bigger job: each list gets its own rule per role.
- **Who may delete in today's app?** You said no user should be able to
  delete on their side (8 Dec). The floor screens are built that way.
  In today's app every manager can still delete in most parts: inventory,
  cash challans, purchase orders, job work, costing, and in Flow (a QC
  receipt, a cut entry, a stock lot, a step, a file, a whole pipeline).
  Some records are locked already, like counted cash. Say if delete should
  be for admin only, and in which parts. Nothing was changed here.
- **Jobwork JW #67: 1 m short of what you said.** It went out on 5 Dec as
  17 TPs, 1,591.5 m in all; you said the lot is 1,592.50 m. The first TP is
  saved as 82 (your screenshot showed 83). Since 21 Dec a job's material
  can't be changed once it went out, so Edit job no longer fixes it. If 83
  is right, say so and Claude corrects that one row in the database.
- **Purchase plan: 0.01 too much on some lines.** For 5.2 m a piece × 48
  pieces the plan says 249.61 m, not 249.6 (a rounding slip; it is never
  too little). About 1 line in 8 has it, and a PO raised from the plan
  carries it. Say yes and the plan shows the exact figure.
- **Old purchase orders without a rate.** Since 27 Dec the rate must be
  typed to receive. But 104 of the 111 finished orders have a line with no rate,
  and a finished order cannot be changed. Say yes and finished orders get
  an "Add rate" for their empty lines (only that, nothing else changes).
  The last-price suggestion (9 Dec) and Fabric analysis (27 Dec) read
  these rates: only about a quarter of fabric meters carry one today.
- **Price Projector AI: which new data should it read? (27 Dec)** Today
  it reads the costing sheet, purchase orders and the other sheets. It
  could also read, for each design (how many of the 27 costed designs have
  that data today):
  1. Job work rates and embroidery part prices against the sheet's labour
     lines (2 designs).
  2. Fabric actually used per piece, from fabric sent on jobs, against
     the sheet's metres per piece (2 designs).
  3. What Cash Challan customers really paid against the master price
     and the cost (5 designs).
  4. Material bought for the design (lace, tassels), same unit only
     (0 so far).
  5. Rejected pieces from QC and job work, as a cost per piece.
  6. Stitch rate × stitches once you confirm the rate is per 1,000.
  Pick the numbers to build.
- **Purchase orders: last price suggestion (9 Dec). Say if any of this
  should change.**
  On the order form, a line shows the last price with a "Use" button:
  on a fabric order, this vendor's last price for that fabric; on a
  material order (your call, 27 Dec), the last price of that SKU's item
  from any vendor. In the order's pop-up, a line with no rate or another
  rate shows the last price.
  Only orders that carry a price count. Few older orders do, so it
  shows rarely until rates are typed in. Since 27 Dec both receive sheets
  offer the newest earlier rate in one tap ("Use ₹…") on a line with no
  rate.
- **Logo on the rest of the papers?** The Arya Designs logo is now on POs,
  cash challans, statements, Jobwork, salary slips and costing (1 Dec). Left
  off for now: stickers and labels (too small), the vendor catalogs and rate
  cards (their own design), the stock reports and the tailor's size sheet
  (fitted to one page). Say which of these should get it too.
- **Purchase orders: what is left after the changes of 27 Nov.** Built and
  live: late after 5 days, Cancel asks a reason, vendor must be in Contacts
  with a phone, Save and approve, forms no longer close on a tap outside,
  the clearer challan screen, "Fabric is for" on every fabric line, and
  repeat orders (type a design's code: its earlier fabrics show, one tap
  fills the line).
  Still open, say yes or no to each:
  1. Older orders without a phone. 13 older orders (4 still open) were
     raised for 5 vendor names that are not in Contacts, so "Remind vendor"
     cannot open their chat. You: add those 5 vendors in Contacts with
     their phone. Then tell Claude, who links the old orders to them.
     Until then a repeat order for them shows the old typed name, and the
     form asks you to add the vendor when you save.
  2. "Fabric is for" is shown only to us. Should it also be printed on the
     order the vendor gets (print and picture)?
  3. Order form: when you pick a vendor, its recent fabrics as one-tap
     buttons before any design code is typed.
  4. Cancel PO: also offer a ready WhatsApp message telling the vendor.
  5. Phone layout: orders and search first, the summary folded into one
     row (you said the page is used mostly on a phone).
  6. The "tap outside does not close a form" rule is in DailyWork only.
     Say "Playbook: same rule" if you want it there too.
  Small one Claude fixes with the next challan change: in "Share Payment
  QR" the phone's Back button closes the whole challan, not just that box.
  Still to answer (they decide further tips): how an order reaches the
  vendor today (picture, typed message or call), and who types the
  deliveries.
- **Size Summariser now reads forms with Sonnet 5.6 (28 Dec 2026).** Your
  saved choice was Sonnet 5.5, which read the ticked circles well. To
  check 5.6: open Minis → Size Summariser, tap "Re-run on…" → Sonnet 5.6
  on two or three earlier forms, and compare the two columns. Each re-run
  costs about as much as a normal run. If 5.6 reads worse, tell Claude.
