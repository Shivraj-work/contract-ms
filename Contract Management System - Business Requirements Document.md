# Business Requirements Document: Contract Management System (CMS)

Version 0.2 (Draft) | 4 December 2026 | Status: For stakeholder review | Prepared by: \[Name, Department\]

## 1. Document Control

| Item | Detail |
| --- | --- |
| Document ID | BRD-CMS-001 |
| Project name | Contract Management System (CMS) |
| Target release | Phase 1 (MVP): \[Target Quarter / Date\] |
| Business owner | \[Head of Legal / Operations\] |
| Reviewers | Legal, Finance, Procurement, Sales, HR, IT |
| Approvers | \[Head of Legal\], \[CFO\], \[CTO\] |
| Distribution list | Executive Leadership, Department Heads, IT Infrastructure, Compliance |
| Related documents | \[IT Security Policy\], \[Procurement & Delegation of Authority Policy\], \[Data Retention Policy\] |
| Technology constraint | Frontend: HTML, Alpine.js, Tailwind CSS. Backend: Node.js. Storage: file system (no database) |
| Version history | v0.1 initial draft; v0.2 added RBAC matrix, confidentiality levels, lifecycle transitions, missing FRs/NFRs, migration, rollout and traceability |

Items in \[square brackets\] are placeholders to be confirmed by the company.

## 2. Executive Summary

The company currently manages contracts through scattered files, email threads and personal follow-ups. This creates risk of missed renewals, slow approvals, lost versions and no single view of obligations. The CMS will be an in-house web application that manages a contract from request to renewal or termination, in one place, with approvals, audit trail, alerts and reporting.

A market review of commercial CLM tools (Ironclad, Conga, Docusign CLM, Sirion, SpotDraft, Juro, PandaDoc, Zoho Contracts and others) shows a mature category. Common user complaints are rigid workflows that are hard to change, weak search and reporting, long implementations, high cost, and unreliable AI extraction. This BRD aims to deliver the core of a CLM tool, designed around those complaints and around the company's own needs, including Indian compliance requirements.

## 3. Business Problem and Opportunity

| # | Problem today | Business impact |
| --- | --- | --- |
| P1 | Contracts stored in email, drives and local folders | Hard to find; no single source of truth |
| P2 | Renewal and notice dates tracked manually | Missed renewals, unwanted auto-renewals, lost negotiation leverage |
| P3 | Approvals done by email and chat | Slow, no audit trail, unclear who is blocking |
| P4 | Multiple untracked versions | Wrong version signed, disputes |
| P5 | Legal is a bottleneck for routine contracts | Delays in sales and procurement |
| P6 | Obligations not tracked after signing | Missed deliverables and payment milestones |
| P7 | Stamp duty and signature records kept informally | Compliance and enforceability risk |

## 4. Objectives and Success Metrics

| Objective | Measure | Target (baseline to be measured first) |
| --- | --- | --- |
| Faster contracting | Average days from request to signature | Reduce by 30% within 6 months of go-live |
| No missed deadlines | Renewals or notice periods missed | Zero for contracts in the system |
| Single source of truth | Active contracts in repository | 100% within 3 months of go-live (legacy import) |
| Findability | Time to locate any contract | Under 1 minute |
| Controlled approvals | Contracts approved through the system | 100% |
| Adoption | Requests raised through CMS vs email | Over 90% after 3 months |

## 5. Scope

### 5.1 In scope

- Contract request and intake
- Templates and clause library
- Drafting, versioning, comments and negotiation tracking
- Configurable approval workflows
- Execution records (signed copy, e-stamp, signatories)
- Central repository with search
- Post-signature management: alerts, obligations, amendments, renewals, termination
- Notifications, dashboards, reports and exports
- User, role and master data administration; audit trail
- Indian compliance fields (GSTIN, PAN, stamp duty, governing law)

### 5.2 Out of scope (initial release)

- Building an in-house e-signature engine (use provider integration later)
- Counterparty self-service login or external negotiation portal in Phase 1 (documents are exchanged by email and uploaded by staff)
- Optical character recognition (OCR) for scanned image-only PDFs in Phase 1 (metadata and summaries are entered manually)
- Native mobile apps (the web UI will be mobile-responsive)
- Full ERP, CRM, invoicing, payment processing or accounting integration (planned for later phases)
- Automated legal risk scoring, AI drafting or automated legal decisions (optional AI assist is Phase 3)

### 5.3 Phasing

| Phase | Focus | Indicative duration\* |
| --- | --- | --- |
| Phase 1 (MVP) | Intake, repository, versions, approvals, alerts, audit, basic reports, legacy import | 10-12 weeks |
| Phase 2 | Clause library, obligations, amendments and renewals, stamp duty, advanced reports, delegation | 8-10 weeks |
| Phase 3 | Integrations, e-sign, AI assist, natural-language search, chat approvals | 8-12 weeks |

\*Estimates only; to be refined by the development team after design.

### 5.4 Dependencies

| # | Dependency | Owner | Needed by |
| --- | --- | --- | --- |
| D1 | Server provisioning, HTTPS certificate, storage volume and backup destination | IT | Before Phase 1 UAT |
| D2 | Authenticated SMTP relay credentials for outbound notifications | IT | Phase 1 Sprint 2 |
| D3 | Approved standard contract templates, metadata fields and initial clause list | Legal | Phase 1 Sprint 1 |
| D4 | Finalised approval matrix (value thresholds, departments, named approvers) | Finance & Legal | Phase 1 Sprint 1 |
| D5 | Legacy contract inventory, file collection and metadata cleanup leads | Legal & Operations | Before Phase 1 cutover |

## 6. Stakeholders and User Roles

| Role | Description | Main permissions |
| --- | --- | --- |
| Admin | IT or system owner | Users, roles, masters, backups, configuration |
| Legal | Contract owners and reviewers | Create and edit contracts, templates and clauses, manage workflows |
| Requester | Sales, procurement, HR and other departments | Raise requests, track status, view own contracts |
| Approver | Finance, department heads, management | Approve, reject or send back |
| Viewer | Read-only stakeholders | View permitted contracts |
| Auditor | Compliance or internal audit | Read-only access to contracts and audit log |

### 6.1 Role-Based Permission Matrix

| Capability | Admin | Legal | Requester | Approver | Viewer | Auditor |
| --- | --- | --- | --- | --- | --- | --- |
| Raise / cancel own intake request | Yes | Yes | Yes | No | No | No |
| Draft, upload versions, edit contract metadata | Support\* | Yes | Own drafts only | No | No | No |
| View Standard / Departmental contracts | Yes | Yes | Own / Dept | Assigned / Dept | Permitted | Yes |
| View Confidential contracts | Yes | If named | If named | If named | If named | Read-only (logged) |
| Approve / reject / send back | No | If assigned | No | Yes (assigned) | No | No |
| Mark contract Executed / upload signed copy | No | Yes | No | No | No | No |
| Manage templates, clauses and approval rules | Config | Yes | No | No | No | No |
| Archive contract (with reason) / set legal hold | Yes | Request only | No | No | No | No |
| Manage users, roles, masters, backups | Yes | No | No | No | No | No |
| View audit log and export reports | Yes | Reports only | Own list | Assigned list | Permitted list | Yes |

\*Admin has system configuration access; operational contract edits by Admin should be exceptional and fully audited.

### 6.2 Contract Confidentiality Levels

| Level | Visibility rule | Typical examples |
| --- | --- | --- |
| Standard (Internal) | Visible to Legal, Admin, Auditor and users in the owning department or entity | Routine vendor MSAs, NDAs, SOWs |
| Restricted (Departmental) | Visible only to the owning department, assigned approvers, Legal, Admin and Auditor | Department-specific pricing or commercial deals |
| Confidential (Named-only) | Visible only to explicitly named users, Admin and Auditor (accesses are logged) | M&A, executive employment, litigation settlements, board matters |

## 7. Assumptions and Constraints

- The system is hosted on a company-controlled server (on-premise or private cloud).
- Initial scale: up to 10,000 contracts, 200 users, 50 concurrent users. Beyond this, the storage decision must be revisited (see Section 17).
- Counterparties do not log in during Phase 1; they exchange documents by email, and staff upload them.
- Email (SMTP) is available for notifications.
- Legal will provide initial templates, clause text and approval rules.
- Technology constraint: HTML pages with Alpine.js and Tailwind CSS; Node.js REST backend; all data stored as files.

## 8. Functional Requirements

Priority uses MoSCoW: M = Must, S = Should, C = Could. Each requirement has a phase (P1 to P3).

### 8.1 User and Access (UA)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| UA-01 | Users log in with email and password; passwords stored hashed | M | P1 |
| UA-02 | Predefined roles (Admin, Legal, Requester, Approver, Viewer, Auditor) | M | P1 |
| UA-03 | Permissions enforced per module and per contract confidentiality level | M | P1 |
| UA-04 | Contracts scoped by department or legal entity | S | P1 |
| UA-05 | Session timeout and lockout after repeated failed logins | M | P1 |
| UA-06 | Single sign-on (Google or Microsoft) | C | P3 |
| UA-07 | Self-service password reset using a time-limited email token | M | P1 |
| UA-08 | User deactivation / offboarding prompts and enforces reassignment of owned contracts and pending approvals | M | P1 |
| UA-09 | User profile and personal notification preference settings | S | P2 |

### 8.2 Contract Intake (IN)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| IN-01 | Request form: type, counterparty, value, currency, term, start date, department, urgency, description | M | P1 |
| IN-02 | Attach supporting documents to a request | M | P1 |
| IN-03 | Requester can see current status and owner of the request | M | P1 |
| IN-04 | Auto-assign request to a Legal owner by type, value or department rules | S | P2 |
| IN-05 | Self-service generation of standard contracts from approved templates when rules allow | S | P2 |
| IN-06 | Save intake form as a draft and resume before submission | S | P1 |
| IN-07 | Duplicate warning when raising a request for a counterparty and contract type that already has an active or in-progress contract | S | P1 |
| IN-08 | Withdraw or cancel a submitted request with a mandatory reason | M | P1 |
| IN-09 | Inline request to add a new counterparty during intake (subject to validation) if not yet in master | S | P2 |

### 8.3 Templates and Clauses (TC)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| TC-01 | Template library with categories, versions and effective dates | M | P1 |
| TC-02 | Placeholders in templates filled from request data | M | P1 |
| TC-03 | Clause library with approved text, fallback text and risk tag | M | P2 |
| TC-04 | Conditional clauses based on value, jurisdiction or type | S | P2 |
| TC-05 | Approval step before a template or clause is published | S | P2 |
| TC-06 | Retire or deactivate old templates without breaking historical contracts created from them | M | P1 |
| TC-07 | Generate a downloadable Word (.docx) or PDF draft populated from template placeholders | M | P1 |

### 8.4 Drafting and Negotiation (DN)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| DN-01 | Upload Word or PDF drafts; each upload creates a new version | M | P1 |
| DN-02 | Version history with who, when and a change note | M | P1 |
| DN-03 | Internal and external comments on a contract | M | P1 |
| DN-04 | Compare two versions (text difference view) | S | P2 |
| DN-05 | Negotiation log: change requested, by whom, outcome, reason | S | P2 |
| DN-06 | Flag clauses that deviate from the clause library or playbook | C | P3 |
| DN-07 | Ingest counterparty email replies and attach to the right contract | C | P3 |
| DN-08 | Tag version stage (Draft, Sent to Counterparty, Received from Counterparty, Final for Approval, Executed) to track negotiation rounds | M | P1 |
| DN-09 | Lock the version designated "Final for Approval" so no edits occur undetected before signature | M | P1 |
| DN-10 | Audit-logged download of historical versions and supporting attachments | S | P2 |

### 8.5 Approvals (AP)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| AP-01 | Approval rules configurable by contract type, value and department, without code changes | M | P1 |
| AP-02 | Sequential and parallel approval steps | M | P1 |
| AP-03 | Approve, reject or send back; comment mandatory on reject and send back | M | P1 |
| AP-04 | Workflow rules can be edited later; running items keep the rules they started with | S | P2 |
| AP-05 | Delegation and out-of-office reassignment | S | P2 |
| AP-06 | Escalation when an approval exceeds its time limit | S | P2 |
| AP-07 | Live board showing all pending reviews, who holds them and for how long | M | P2 |
| AP-08 | Approve directly from an email link | C | P3 |
| AP-09 | Invalidate prior approvals and require re-approval if key commercial fields (value, dates, counterparty) or the final document version change after approval begins | M | P1 |
| AP-10 | Enforce separation of duties: a requester or drafter cannot be the sole or final approver of their own contract | M | P1 |
| AP-11 | Configurable SLA target (hours or business days) per approval step to drive reminders and escalations | S | P2 |

### 8.6 Execution and Signature (SG)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| SG-01 | Mark a contract executed by uploading the signed copy with signing date and signatories | M | P1 |
| SG-02 | Record e-stamp or stamp duty details: state, amount, certificate number, document | M | P1 |
| SG-03 | Auto-create follow-up tasks for Finance, Procurement or Operations on execution | S | P2 |
| SG-04 | Stamp duty calculator using the state master | S | P2 |
| SG-05 | Integration with an e-signature provider, including Aadhaar-based eSign | S | P3 |
| SG-06 | Capture execution details: execution date, effective date, internal signatory, counterparty signatory (name and designation) and signing mode (Wet-ink/Scan, DSC, eSign) | M | P1 |
| SG-07 | Stamp duty applicability flag (Applicable, Exempt, Not Applicable); stamp details are mandatory when Applicable, and exemption reason is mandatory otherwise | M | P1 |
| SG-08 | Reminder alert if a contract remains in Sent for Signature beyond a configurable number of days | S | P2 |

### 8.7 Repository and Search (RS)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| RS-01 | Central repository with metadata: parties, type, value, dates, owner, status, jurisdiction, renewal terms | M | P1 |
| RS-02 | Search across metadata, titles and extracted text of Word and text-based PDF files | M | P1 |
| RS-03 | Filters, sorting and saved views | M | P1 |
| RS-04 | Bulk import of legacy contracts from CSV plus files, with a validation report and review queue | M | P1 |
| RS-05 | Link related documents (master agreement, SOW, amendment, NDA) | S | P2 |
| RS-06 | One-page contract summary for non-legal readers | S | P2 |
| RS-07 | Natural-language questions across the portfolio | C | P3 |
| RS-08 | Auto-generate an immutable, human-readable unique contract reference ID (for example `CMS-2026-0001`) on creation | M | P1 |
| RS-09 | Flag uploaded or imported image-only PDFs lacking selectable text as "OCR pending / metadata-search only" | S | P1 |
| RS-10 | Export a complete contract bundle (metadata summary, signed copy, versions, approvals and audit trail) as a ZIP archive | S | P2 |

### 8.8 Post-signature Management (PS)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| PS-01 | Alerts for expiry, renewal and notice-period deadlines; defaults 90, 60 and 30 days, configurable | M | P1 |
| PS-02 | Obligation register: description, owner, due date, recurrence, status | M | P2 |
| PS-03 | Amendment, renewal and termination workflows with approvals | M | P2 |
| PS-04 | Manual tracking of contract value and spend against it | S | P2 |
| PS-05 | Link ERP payment or delivery data to obligations and flag breaches | C | P3 |
| PS-06 | Automatic status transitions: `Executed (Active)` to `Expiring` on entering the notice/expiry window, and `Expiring` to `Expired` after end date unless renewed or confirmed auto-renewed | M | P1 |
| PS-07 | Auto-renewal handling: capture auto-renew flag, renewal term length and opt-out notice deadline; require human confirmation before extending end date | M | P1 |
| PS-08 | Termination and dispute tracking: notice date, effective termination date, reason, settlement/penalty notes and supporting files | M | P2 |

### 8.9 Notifications (NT)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| NT-01 | In-app notifications for tasks, approvals and deadlines | M | P1 |
| NT-02 | Email notifications | M | P1 |
| NT-03 | Daily digest email | S | P2 |
| NT-04 | WhatsApp, Teams or Slack notifications and quick actions | C | P3 |
| NT-05 | User preferences for optional notifications while keeping approval, escalation and expiry alerts mandatory | S | P2 |
| NT-06 | Log failed email deliveries with automatic retry queue and Admin alert on repeated SMTP failures | M | P1 |

### 8.10 Reporting (RP)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| RP-01 | Dashboard: contracts by status and type, expiring soon, pending approvals | M | P1 |
| RP-02 | Export lists and reports to CSV | M | P1 |
| RP-03 | Counterparty view: all contracts and exposure per counterparty | S | P2 |
| RP-04 | Cycle-time and bottleneck report | S | P2 |
| RP-05 | Scheduled reports by email | C | P3 |
| RP-06 | Compliance and exception report: contracts missing stamp details, approaching notice deadlines or awaiting legacy review | S | P1 |

### 8.11 Administration and Audit (AD)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| AD-01 | Manage users, roles and master data (types, departments, entities, counterparties) | M | P1 |
| AD-02 | Append-only audit log: user, time, action, record, before and after values | M | P1 |
| AD-03 | Backup and restore from the admin screen | M | P1 |
| AD-04 | Retention periods and legal hold | S | P2 |
| AD-05 | Multi-entity and multi-currency support | S | P2 |
| AD-06 | System settings screen for alert lead days, session timeout, lockout threshold, upload size/type limits and SMTP test email | M | P1 |
| AD-07 | Enforce archival and legal hold rules: archived contracts stay hidden from default active lists (accessible to Admin/Auditor), and legal hold blocks purge | S | P2 |

### 8.12 India Compliance (IC)

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| IC-01 | Capture counterparty GSTIN and PAN with format validation | M | P1 |
| IC-02 | Capture governing law, jurisdiction and arbitration seat as fields | M | P1 |
| IC-03 | State-wise stamp duty master maintained by Admin | S | P2 |
| IC-04 | Proper display and storage of Hindi, Marathi and other Indian-language documents | C | P3 |
| IC-05 | Capture counterparty MSME (Udyam Registration) flag and highlight contracts subject to the 45-day payment timeline under the MSMED Act | S | P2 |
| IC-06 | DPDP Act 2023 tracking: flag contracts processing personal data, track Data Processing Addendum (DPA) attachment and record retention basis | S | P2 |

### 8.13 AI Assist (AI), optional

| ID | Requirement | Pri | Phase |
| --- | --- | --- | --- |
| AI-01 | Extract key fields from uploaded contracts; each value shows its source text and confidence, and low-confidence values go to human review | C | P3 |
| AI-02 | Contract summary and question answering, with sources shown | C | P3 |
| AI-03 | First-draft generation from a term sheet, always reviewed by Legal | C | P3 |

## 9. Contract Lifecycle and Business Rules

### 9.1 Status flow

Request Submitted, then In Drafting, then In Review and Negotiation, then In Approval, then Approved, then Sent for Signature, then Executed (Active). From Active a contract moves to Expiring, then Renewed, Expired or Terminated. A request can also begin as Draft (saved intake) or end as Rejected, Cancelled or Archived. Legacy active or historical contracts enter directly at Executed (Active), Expired or Archived via bulk import.

#### Allowed State Transitions

| From status | Action / Event | To status | Actor(s) | Guard / Side effect |
| --- | --- | --- | --- | --- |
| *(New)* | Save intake without submitting | Draft | Requester, Legal | Saved to owner's draft list; no reference number assigned until submitted (or draft ID only) |
| Draft / *(New)* | Submit contract request | Request Submitted | Requester, Legal | Immutable reference ID generated; intake notifications sent |
| Request Submitted | Assign & begin drafting | In Drafting | Legal | Owner assigned; template/draft created |
| Request Submitted / In Drafting | Cancel / withdraw request | Cancelled | Requester, Legal | Mandatory cancellation reason recorded |
| In Drafting | Send for review / counterparty negotiation | In Review and Negotiation | Legal | At least one draft version uploaded; comments & version stage tracked |
| In Review and Negotiation | Submit for approval | In Approval | Legal | Designated "Final for Approval" version locked; approval chain snapshot created |
| In Approval | Reject | Rejected | Approver | Mandatory rejection comment recorded; owner notified |
| In Approval | Send back for edits | In Drafting / In Review and Negotiation | Approver | Mandatory comment recorded; prior approvals cleared |
| In Approval | All required steps approved | Approved | System (on final Approver decision) | Owner notified; ready for signature |
| Approved / In Approval | Edit key commercial fields or upload new version | In Review and Negotiation | Legal | Existing approvals invalidated; re-approval required (BR-10) |
| Approved | Dispatch for signing | Sent for Signature | Legal | Locked approved version used; signature reminder clock starts |
| Sent for Signature | Upload signed copy & stamp details | Executed (Active) | Legal | Signed copy + execution/effective dates + stamp applicability/details validated (BR-03, BR-12) |
| Legacy Import | Import active / historical contract | Executed (Active) / Expired | Admin, Legal | Validated via legacy import batch; flagged for review if fields incomplete |
| Executed (Active) | Enter notice / expiry window | Expiring | System (daily scheduler) | Alerts triggered at 90/60/30 days or notice-period offset (BR-07) |
| Expiring / Executed (Active) | Complete renewal workflow or confirm auto-renewal | Renewed | Legal | New linked contract or extended end date recorded (PS-03, PS-07) |
| Expiring | End date passes without renewal | Expired | System (daily scheduler) | Expiry notification sent |
| Executed (Active) / Expiring | Complete termination workflow | Terminated | Legal | Termination date, reason and supporting file recorded |
| Expired / Terminated / Cancelled / Rejected | Archive record | Archived | Admin | Mandatory archive reason recorded; blocked if under legal hold (BR-04, AD-07) |

### 9.2 Business rules

| ID | Rule |
| --- | --- |
| BR-01 | Approval levels depend on value, for example above ₹10 lakh needs Finance Head, above ₹1 crore needs CFO. Thresholds are examples to be confirmed. |
| BR-02 | Any change to standard clauses requires Legal approval. |
| BR-03 | A contract cannot be marked Executed without an uploaded signed copy. |
| BR-04 | Contracts are never deleted; they are archived, and Admin can only archive with a recorded reason. |
| BR-05 | Confidential contracts are visible only to named users, Admin and Auditor (read-only, access logged). |
| BR-06 | Every status change, approval and permission change is written to the audit log. |
| BR-07 | Renewal alerts are calculated from the notice period, not only the expiry date. |
| BR-08 | A rejected or sent-back approval returns the contract to its owner with the reason recorded. |
| BR-09 | Separation of duties: a requester or contract drafter cannot be the sole or final approver of their own contract. |
| BR-10 | Uploading a new document version or changing key commercial terms (value, dates, counterparty) after approval starts invalidates prior approvals and restarts the workflow. |
| BR-11 | Only the version locked as "Final for Approval" may move to Sent for Signature and be paired with the final signed copy. |
| BR-12 | Stamp duty details are mandatory when stamp duty is marked Applicable; if marked Exempt or Not Applicable, an exemption reason must be recorded. |
| BR-13 | Auto-renewing contracts alert owners before the opt-out notice deadline and require explicit human confirmation before extending the term in the system. |
| BR-14 | Deactivating a user requires reassigning all active contract ownership and pending approvals held by that user. |
| BR-15 | Every submitted contract receives an immutable unique reference ID upon creation that never changes across edits or renewals. |

## 10. Key Data Entities

| Entity | Key fields |
| --- | --- |
| Contract | Internal UUID, human-readable reference ID, title, type, status, parent/related contract IDs, counterparty ID, value, currency, start/effective date, execution date, end date, renewal type (Fixed, Auto-renew, Evergreen, One-time), renewal term, notice period days, notice deadline date, owner, department, entity, confidentiality level, named confidential users, governing law, jurisdiction, arbitration seat, stamp applicability, stamp details, internal/counterparty signatories, final approved version ID, personal-data/DPA flag, legal hold flag, archived flag & reason, legacy import flag, record version (for concurrency) |
| Version | Contract ID, version number, stage tag, file path, original filename, MIME type, file size, SHA-256 checksum, extracted text path, OCR-pending flag, uploaded by, date, change note, locked flag |
| Counterparty | ID, name, type (Vendor, Customer, Partner, Other), GSTIN, PAN, MSME/Udyam flag & number, country/state, address, contacts, status (Active, Inactive) |
| Template and Clause | ID, name, category, text/file, placeholders, fallback text, risk tag, version, effective date, status (Draft, Published, Retired) |
| Workflow Rule | ID, name, conditions (type, value range, department, entity), sequential/parallel steps, SLA hours, version, effective date, active flag |
| Approval | Contract ID, workflow rule snapshot, step number, approver, decision, comment, delegated-from user, decided at |
| Delegation | ID, delegator user ID, delegate user ID, start date, end date, active flag |
| Negotiation Log | Contract ID, round number, requested by, clause/topic, outcome, reason, date |
| Obligation | Contract ID, description, owner, due date, recurrence, status, completion note |
| Comment | Contract ID, author, text, internal or external flag, time |
| User and Role | ID, name, email, password hash, role, department, entities, failed login count, lock-until time, status (Active, Deactivated), notification preferences |
| Notification | ID, user, event type, channel (in-app, email), message, link, read flag, delivery status, retry count, time |
| Audit entry | Sequence/hash chain, time, user, action, record type & ID, before, after, IP/session context |
| Import Batch | Batch ID, uploaded by, time, total rows, imported count, failed count, validation report path |
| Masters & Settings | Contract types, departments, entities, states and stamp duty rates, system configuration (alert days, timeouts, upload limits, SMTP settings) |

## 11. Non-functional Requirements

| Area | Requirement |
| --- | --- |
| Performance | Pages load in under 2 seconds and search returns in under 3 seconds at the target scale of 10,000 contracts |
| Data integrity & concurrency | Writes are atomic (write to a temporary file on the same filesystem, then rename). Only one writer at a time per record, with a file/in-memory lock and stale-lock timeout recovery. Optimistic concurrency control (record version check) prevents silent overwrites when two users edit the same contract simultaneously. |
| File upload & storage limits | Configurable max file size (default 25 MB per file); allowed extensions (`.pdf`, `.docx`, `.doc`, `.xlsx`, `.csv`, `.png`, `.jpg`); server-side MIME/magic-byte validation; filename sanitisation; SHA-256 checksum stored per file; disk-usage warning alert to Admin at 80% capacity |
| Security | HTTPS only (TLS 1.2+); bcrypt or Argon2id password hashing with minimum complexity rules; role and confidentiality checks on every API call; authenticated downloads only (never direct file path); CSRF protection, rate limiting on login/reset endpoints, secure session cookies (`HttpOnly`, `SameSite`, `Secure`), Content Security Policy (CSP) and XSS/injection protections |
| Encryption | Encryption at rest for uploaded documents and sensitive data files (Should) |
| Audit | Audit log is append-only and tamper-evident, for example with a chained hash per entry (Should) |
| Availability & DR | 99% during business hours; RPO 24 hours, RTO 4 hours; automatic daily encrypted backup copied off-server with checksum verification; 30-day retention; restore tested quarterly |
| Usability & accessibility | Responsive on desktop, tablet and mobile; approvals completable in a few clicks on a phone; target WCAG 2.1 Level AA basics (keyboard navigation, contrast, form labels, focus states) |
| Browsers | Latest two versions of Chrome, Edge, Firefox and Safari |
| Maintainability & observability | All file access goes through one storage layer so it can be replaced later; configuration in files; structured JSON logs with rotation; `/health` endpoint; Admin alerts on scheduler, backup or repeated SMTP failure |
| Localization | Default timezone `Asia/Kolkata` (IST, UTC+05:30) for deadlines, reminders and audit timestamps; support Indian numbering format (lakhs/crores) alongside multi-currency display |
| Compliance | Align with India's Digital Personal Data Protection Act 2023 and the Information Technology Act 2000; confirm with legal counsel |

## 12. Solution Architecture (High Level)

### 12.1 Layers

- **Presentation:** static HTML pages; Alpine.js for interactivity and state; Tailwind CSS for styling. No heavy build pipeline is required.
- **Application:** Node.js REST API returning JSON, with modules for authentication, contracts, workflow, notifications, search, reports and admin.
- **Scheduler:** a background job inside the Node.js service for daily alert checks, status transitions (`Expiring` / `Expired`), digests and backups.
- **Storage layer:** one internal module that reads and writes all files, applies locking, optimistic version checks and atomic writes, and writes audit entries.

### 12.2 File storage layout

```
/data
  /contracts/{contractId}/contract.json
  /contracts/{contractId}/versions/   (uploaded drafts, signed copies, extracted text)
  /contracts/{contractId}/comments.json
  /contracts/{contractId}/approvals.json
  /contracts/{contractId}/obligations.json
  /templates/   /clauses/   /counterparties/
  /workflows/   /delegations/
  /users/   /roles/   /masters/   /settings/
  /notifications/{userId}.json
  /imports/     (legacy CSV files and validation reports)
  /index/       (search and list indexes, rebuilt from source files)
  /audit/       (one append-only log per month)
  /backups/
  /tmp/         (staging directory on same filesystem for atomic writes)
```

### 12.3 Design principles

- One folder per contract keeps all related data together and makes backup and export simple.
- Search and list pages use a lightweight index built from source files and persisted under `/data/index/` so it can be rebuilt cleanly at any time while keeping Node.js memory bounded (metadata and tokens indexed in memory; full extracted document bodies paged or indexed without loading every raw PDF binary into RAM).
- Human-readable JSON is used for records; documents stay in their original format.
- The storage layer is the only code that touches the disk, so moving to a database later does not require rewriting the rest of the system.

## 13. Key User Screens (UI Scope)

| Screen | Primary users | Purpose (Phase 1 unless noted) |
| --- | --- | --- |
| Login & Password Reset | All | Email/password sign-in, lockout notice, forgot/reset password |
| Home Dashboard | All | Contracts by status/type, expiring soon, pending approvals, compliance alerts |
| Contract Request Form | Requester, Legal | Guided intake, duplicate check, draft save, file attachments, template selection |
| Contract Repository | All | Search bar (metadata + full text), filters, saved views, CSV export |
| Contract Detail Workspace | All (permitted) | Tabbed view: Overview & Compliance, Versions & Stage Tags, Comments, Approvals, Obligations (P2), Audit History |
| Approval Inbox | Approver | Mobile-friendly queue to review final version, approve, reject or send back |
| Templates & Masters | Legal, Admin | Manage templates, counterparties, contract types, departments, entities |
| Legacy Bulk Import | Admin, Legal | Upload CSV + document ZIP, dry-run validation report, review queue |
| Admin & Settings | Admin | Users/offboarding reassignment, workflow rules, system settings, backups, audit log |

## 14. Integrations

| Integration | Purpose | Phase |
| --- | --- | --- |
| SMTP email | Notifications and digests | P1 |
| CSV import and export | Legacy migration and reporting | P1 |
| E-signature provider | Digital signing, Aadhaar eSign | P3 |
| ERP and accounting | Obligation and payment tracking | P3 |
| CRM | Pull deal and customer data into requests | P3 |
| Teams, Slack, WhatsApp | Notifications and quick approvals | P3 |
| Single sign-on | Login with company account | P3 |

## 15. Legacy Data Migration Strategy

To achieve 100% active contract coverage within 3 months of go-live without disrupting daily contracting:

1. **Migration Scope & Waves:** Wave 1 imports all currently active contracts and those expiring within 12 months; Wave 2 imports remaining historical/expired contracts needed for reference.
2. **CSV + File Bundle Format:** Admin/Legal prepares a UTF-8 CSV mapping each contract row to one or more file paths in an uploaded bundle. Mandatory fields: title, contract type, counterparty name, status (`Executed (Active)` or `Expired`), start date, end date (or Evergreen flag), owner email, department and file path.
3. **Dry-Run & Validation:** Every import runs a validation check first (duplicate reference check, valid dates, valid owner/department, GSTIN/PAN format, missing file path check) and outputs a downloadable validation report before committing records.
4. **Incomplete Metadata & Scanned PDFs:** Rows with missing non-critical fields (e.g. missing notice period or PAN) can be imported into a "Needs Legacy Review" queue assigned to the contract owner. Image-only scanned PDFs are flagged "OCR pending / metadata-search only" (`RS-09`).
5. **Idempotency & Rollback:** Each import is tracked as an `Import Batch`; re-running a corrected CSV updates or skips already-imported rows by external legacy ID without creating duplicates.

## 16. Rollout, Training and Change Management

| Activity | Description | Timing |
| --- | --- | --- |
| Pilot rollout | Launch with Legal and one high-volume department (Sales or Procurement) to validate workflows and templates | Weeks 1–2 post Phase 1 build |
| Role-based training & SOPs | Short walkthroughs and 1-page quick-reference guides for Requesters, Approvers, Legal and Admin | Before company-wide go-live |
| Email-intake cutover policy | Management directive announcing that new contract requests and approvals via email/chat are no longer accepted after cutover date | Company-wide go-live |
| Hypercare support | Daily triage of user issues, workflow tweaks and legacy import cleanup for the first 4 weeks | Weeks 1–4 after go-live |

## 17. Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| File-based storage has no transactions, limited concurrent-write handling and weaker reporting at scale | Data corruption or slow performance as usage grows | Atomic writes, locking and optimistic concurrency; bounded search index; single storage layer; defined review trigger: if contracts exceed 10,000, concurrent users exceed 50, or reporting needs become complex, migrate to SQLite or PostgreSQL |
| Single server is a single point of failure | Downtime or data loss | Daily encrypted backups to an off-server location (RPO 24h / RTO 4h); documented restore procedure; tested restores |
| Sensitive documents stored as plain files | Data leak | Strict server file permissions, authenticated downloads only, encryption at rest, confidential-access logging |
| Low user adoption | System becomes a second place to look | Simple request form, pilot rollout, training, management mandate, legacy import so the system is complete from day one |
| Poor legacy data quality | Wrong metadata and alerts | Dry-run validation report, review queue, a named owner per contract |
| Scope creep | Delay | Strict phasing; MVP defined in Section 5.3 |
| AI extraction errors (Phase 3) | Wrong decisions | Source text and confidence shown; human review required |
| Legal or regulatory misinterpretation | Compliance gap | Legal counsel reviews stamp duty, e-sign, MSMED and DPDP requirements |

## 18. Acceptance Criteria (Phase 1)

- A user can log in with email and password, reset a forgotten password via email token, gets locked out after repeated failed attempts, and passwords are stored hashed (`UA-01`, `UA-05`, `UA-07`).
- Deactivating a user requires reassigning their active contracts and pending approvals (`UA-08`, `BR-14`).
- A Requester can save a draft, raise a contract request with attachments, receive a unique reference ID, see duplicate warnings, and track its status (`IN-01`..`IN-03`, `IN-06`, `IN-07`, `RS-08`).
- Legal can generate a draft from a template, upload drafts with version stage tags, view version history, lock a version as Final for Approval, and add internal/external comments (`TC-01`, `TC-02`, `TC-07`, `DN-01`..`DN-03`, `DN-08`, `DN-09`).
- An approval rule by value routes a contract to the right approvers; self-approval is blocked; reject/send-back requires a comment and returns the contract to its owner; editing key terms or uploading a new version invalidates prior approvals (`AP-01`..`AP-03`, `AP-09`, `AP-10`, `BR-08`..`BR-10`).
- A contract cannot be marked Executed without an uploaded signed copy, signatory/execution dates, and either stamp details (when Applicable) or a recorded exemption reason (when Exempt/Not Applicable) (`SG-01`, `SG-02`, `SG-06`, `SG-07`, `BR-03`, `BR-12`).
- GSTIN and PAN fields reject invalid formats on intake/counterparty save (`IC-01`).
- Renewal alerts arrive by email and in-app at configured intervals based on notice period and expiry date, and contracts transition automatically to `Expiring` and `Expired` (`PS-01`, `PS-06`, `PS-07`, `NT-01`, `NT-02`, `BR-07`).
- Search finds contracts by party, title, metadata and text-based document content; image-only PDFs are flagged; dashboard counts match repository lists; lists export to CSV (`RS-02`, `RS-03`, `RS-09`, `RP-01`, `RP-02`).
- At least 95% of the legacy sample file imports cleanly after dry-run validation, with failures listed in the validation report (`RS-04`).
- The audit log records every status change, approval, confidential access and permission change; no user can edit or delete entries (`AD-02`, `BR-06`).
- Concurrent edits by two users on the same contract do not corrupt or silently overwrite data (`NFR Data integrity`).
- A backup can be restored on a test server with all data and uploaded files intact (`AD-03`).
- Users cannot see contracts outside their role or confidentiality permissions, including via direct file URL (`UA-03`, `BR-05`).

## 19. Requirements Traceability Matrix

### 19.1 Business Problem to Requirement Coverage

| Problem | Requirement areas addressing it | Phase 1 coverage |
| --- | --- | --- |
| P1: Scattered files, no single source of truth | RS-01..RS-04, RS-08, RS-09 | Central repository, search, legacy import |
| P2: Manual renewal & notice tracking | PS-01, PS-06, PS-07, NT-01, NT-02, BR-07 | Automated status transitions & notice-based alerts |
| P3: Slow email/chat approvals, no audit trail | AP-01..AP-03, AP-09, AP-10, AD-02 | Configurable workflow rules, audit log |
| P4: Multiple untracked versions | DN-01..DN-03, DN-08, DN-09, BR-11 | Version history, stage tags, final version lock |
| P5: Legal bottleneck for routine contracts | TC-01, TC-02, TC-07, IN-01..IN-03 (plus P2 IN-05) | Standardized intake & template population |
| P6: Post-signing obligations untracked | PS-02, PS-04, SG-03 (Phase 2) | Core metadata & alerts in P1; full register in P2 |
| P7: Informal stamp duty & signature records | SG-01, SG-02, SG-06, SG-07, IC-01, IC-02 | Mandatory signed copy, stamp & compliance fields |

### 19.2 Requirement Count Summary

| Module | P1 (MVP) | P2 | P3 | Total |
| --- | --- | --- | --- | --- |
| UA (User & Access) | 7 | 1 | 1 | 9 |
| IN (Intake) | 6 | 3 | 0 | 9 |
| TC (Templates & Clauses) | 4 | 3 | 0 | 7 |
| DN (Drafting & Negotiation) | 5 | 3 | 2 | 10 |
| AP (Approvals) | 5 | 5 | 1 | 11 |
| SG (Execution & Signature) | 4 | 3 | 1 | 8 |
| RS (Repository & Search) | 6 | 3 | 1 | 10 |
| PS (Post-signature) | 3 | 4 | 1 | 8 |
| NT (Notifications) | 3 | 2 | 1 | 6 |
| RP (Reporting) | 3 | 2 | 1 | 6 |
| AD (Admin & Audit) | 4 | 3 | 0 | 7 |
| IC (India Compliance) | 2 | 3 | 1 | 6 |
| AI (AI Assist) | 0 | 0 | 3 | 3 |
| **Total** | **52** | **35** | **13** | **100** |

## 20. Open Questions

1. What is the main pain point today: findability, missed renewals, slow approvals or legal workload? This sets Phase 1 priorities.
2. What are the contract types and approximate yearly volume of each?
3. What are the approval thresholds and who are the approvers?
4. How many legacy contracts exist, and in what format (scanned, Word, paper)?
5. Which systems must connect first: ERP, CRM or accounting?
6. Will counterparties ever need portal access?
7. Where will the system be hosted, and who owns backups and security?
8. Is Aadhaar eSign or another provider required, and which one?
9. Are there contracts that need data kept inside India or inside a specific legal entity?
10. Who will own the system after go-live?
11. What are the exact retention periods per contract type after expiry or termination?
12. Which departments should participate in the Phase 1 pilot before company-wide rollout?

## 21. Glossary

| Term | Meaning |
| --- | --- |
| CLM | Contract lifecycle management |
| BRD | Business requirements document |
| MoSCoW | Must, Should, Could prioritisation |
| SOW | Statement of work |
| MSA | Master services agreement |
| NDA | Non-disclosure agreement |
| GSTIN | Goods and Services Tax identification number |
| PAN | Permanent Account Number |
| MSME | Micro, Small and Medium Enterprises (registered with Udyam under the MSMED Act) |
| DPDP Act | India's Digital Personal Data Protection Act, 2023 |
| e-Stamp | Electronic stamp duty certificate issued through authorised portals (e.g., SHCIL) |
| DSC | Digital Signature Certificate |
| Aadhaar eSign | Online electronic signature service using Aadhaar authentication under the IT Act, 2000 |
| Arbitration Seat | Legal jurisdiction governing arbitration proceedings and supervisory courts |
| Notice Period | Lead time before expiry/renewal by which a party must give notice to terminate or opt out |
| Legal Hold | Temporary suspension of normal data deletion/archival due to pending litigation, audit or investigation |
| RBAC | Role-based access control |
| SLA | Service-level agreement (target response or turnaround time) |
| OCR | Optical character recognition (extracting searchable text from scanned images) |
| SMTP | Simple Mail Transfer Protocol (email delivery) |
| RPO / RTO | Recovery Point Objective (max tolerable data loss) / Recovery Time Objective (max tolerable downtime) |
| Obligation | A duty or deliverable in a contract with an owner and due date |
| Playbook | Company's preferred and fallback positions on contract terms |

## 22. Sign-off

| Name | Role | Signature | Date |
| --- | --- | --- | --- |
| \[Name\] | Business Owner |  |  |
| \[Name\] | Legal |  |  |
| \[Name\] | Finance |  |  |
| \[Name\] | IT |  |  |
