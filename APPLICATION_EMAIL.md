# Application email draft — Fluence Full-Stack Developer

> Draft for Vikas's review. Do not send until the GitHub repo exists and
> the placeholders are filled. Re-read the live listing before sending and
> follow any wording/format requirements it states.

**To:** techjobs@fluencetraining.com
**Subject:** Full-Stack Developer application — Vikas Pandey (LendLoop take-home)

---

Hello Fluence team,

I'm applying for the Full-Stack Developer role (via Remotive). Step 1, the
LendLoop take-home, is complete:

- **GitHub repository:** https://github.com/Vk-codes/lendloop-
- **Portfolio:** https://vk-codes.github.io/
- **LinkedIn:** https://www.linkedin.com/in/vikas-781280376/
- **GitHub profile:** https://github.com/Vk-codes

LendLoop is a neighborhood tool-lending board built with Next.js (App
Router), Clerk auth, Convex for data/backend logic, TypeScript, and n8n
automation. It includes a public page showing tool name + category only
(no owner details), authenticated listing/borrowing with approve/decline
and return tracking, admin/user role-based access enforced inside Convex
functions, and two n8n workflows (exported JSON in the repo): HMAC-signed
request notifications, and a daily overdue-reminder workflow that fetches
from a Convex HTTP endpoint and writes reminder status back idempotently,
plus an error-handler workflow so failures are never silent. The README
covers local setup (including docker-compose for n8n), environment
variables, architecture, security/data-minimization decisions, and what I
would change for production.

**Security/privacy consideration:** I enforced authorization server-side in
every Convex function (role + ownership checks, never trusting the UI),
minimized data at each boundary — the public API returns name/category
only, and webhook payloads carry just the fields a notification needs,
HMAC-signed — and made automation write-backs idempotent. In a healthcare
context I would go further: keep PHI out of automation payloads entirely
(send an opaque record id + event type, fetch details via an authorized
API), add audit trails for sensitive-record access, least-privilege roles,
and managed secret rotation, so a compromised workflow or log can never
leak patient data.

Optional bonus projects:
1. TerraSensor — Rust/Axum endpoint-telemetry ingestion gateway (mTLS,
   Kafka → Cassandra) with a Next.js fleet dashboard, built at Terrabridge
   Solutions. <PASTE LINK IF PUBLIC, ELSE REMOVE>
2. AI fraud-detection / LLM inference work — vLLM-based LLM/VLM pipelines
   and computer-vision detection at Terrabridge Solutions.
   <PASTE LINK IF PUBLIC, ELSE REMOVE>

Briefly about me: 3.5+ years across backend engineering, AI/ML and
distributed systems — currently Product Engineer I (AI/ML Engineer) at
Terrabridge Solutions (Python/FastAPI, Rust, Kafka, Kubernetes, PyTorch/
YOLO, LLM/VLM inference, RAG), previously Product Engineer at EcoMail
(Java/Spring Boot, Python/Django, PCI DSS). Based in Gurugram, India,
working remotely; rate $15/hour, 30-day notice period. Resume attached.

Thank you for considering my application — I'd welcome a walkthrough of
the solution.

Best regards,
Vikas Pandey
vipvk007@gmail.com | Gurugram, India
