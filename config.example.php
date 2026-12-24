<?php

declare(strict_types=1);

/**
 * Copy this file to config.php (which is git-ignored) and fill in real values.
 * config.php is required by public/index.php and must never be committed.
 */
return [
    // HTTP Basic Auth in front of every page (enforced server-side by src/BasicAuth.php, before
    // any page content is sent — not the removed client-side nav filter, see the
    // volta-analytics-auth history for why that one doesn't count as real security). Leave this
    // whole block OUT of config.php to keep the site open with no password; add it to turn the
    // gate on. If daily-mail-sender/config.json also has an 'auth' block, keep the two in sync —
    // the automated Daily Mail download authenticates with those same credentials.
    'basic_auth' => [
        'username' => 'CHANGE_ME',
        'password' => 'CHANGE_ME',
    ],

    // ARGUS, formerly Risk Assessment (public/argus/), has its OWN login, for people who may open only that page:
    // the site-wide 'basic_auth' login above does NOT open it once this block is filled in, and this login
    // opens nothing else. Leave it out (or CHANGE_ME) and the page falls back to 'basic_auth' -- never open.
    'basic_auth_riskassessment' => [
        'username' => 'CHANGE_ME',
        'password' => 'CHANGE_ME',
    ],
    // ARGUS refreshes every minute even when nobody has it open (2026-12-10): one crontab line on the server.
    // The login goes into a netrc file readable only by the cron user (chmod 600), never into git or the command line:
    //   ~/.volta-risk-netrc:  machine reporting.volta.ge login <the block above's username> password <its password>
    //   * * * * * curl -s --max-time 170 --netrc-file ~/.volta-risk-netrc "https://reporting.volta.ge/argus/poll.php?cron=1" >/dev/null 2>&1
    // (Until the block above is filled in, use the site-wide basic_auth login.)

    // Volta Finance (public/finance/) has its OWN login too, same rules: this login opens only that page, and the
    // site-wide login does not open it once this block is filled in. Leave it out (or CHANGE_ME) and the page asks for
    // the site-wide login -- never open.
    'basic_auth_finance' => [
        'username' => 'CHANGE_ME',
        'password' => 'CHANGE_ME',
    ],
    // Opens volta-finance/Volta_Finance.enc, the encrypted copy of that page (volta-finance/tools/encrypt_page.py):
    // the content of finance_page_key.txt. Not a password anyone types.
    'finance_page_key' => 'CHANGE_ME',

    'db' => [
        'host' => 'myvolta.info',
        'port' => 3306,
        'database' => 'myvolta8_voltadb',
        'username' => 'myvolta8_analysis',
        'password' => 'CHANGE_ME',
    ],

    // VoltaStoreDB (the new database, "Volta Database Gia's") — read by public/index.php for the live
    // Volta_Analytics_New DB dashboard. Without this block the page falls back to the last committed build.
    'voltastoredb' => [
        'host' => 'replica.ctywygswaaft.eu-central-1.rds.amazonaws.com',
        'port' => 3306,
        'database' => 'VoltaStoreDB',
        'username' => 'readonly_widgera',
        'password' => 'CHANGE_ME',
    ],

    // Business-set monthly goals — not derived from the database. Update here when targets change.
    'targets' => [
        'applications' => 2500,
        'amount' => 1900000,
    ],

    // RS.ge WayBillService + ntosservice (invoices) — 'su' format is "{service-user}:{TIN}",
    // NOT the portal login username. A dedicated RS.ge "service user" must be created in the
    // RS.ge cabinet first (see the volta_rsge_api Claude memory for how).
    'rsge' => [
        'su' => 'SERVICE_USER:TIN',
        'sp' => 'SERVICE_USER_PASSWORD',
        'invoice_user_id' => 0,  // returned by the RS.ge auth/chek call for this service user
        'invoice_un_id' => 0,    // returned by the RS.ge auth/chek call for this service user
    ],
];
