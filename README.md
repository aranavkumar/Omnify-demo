<p align="center">
  <a href="https://pseudodev-omnify-demo.onrender.com/"><img src="docs/omnify-grid.svg" width="100%" alt="Omnify by PseudoDev — One complaint. Every desk in sync. Open the live demo."></a>
</p>

<h1 align="center">Consumer Grievance Intelligence System</h1>
<p align="center">Odisha Energy Innovation Hackathon 2027 &nbsp;·&nbsp; PS 06 &nbsp;·&nbsp; Student category</p>

<p align="center">
  <a href="https://pseudodev-omnify-demo.onrender.com/"><strong>▶ Launch Omnify</strong></a> &nbsp; &nbsp;·&nbsp; &nbsp;
  <a href="https://pseudodev-omnify-demo.onrender.com/login"><strong>Officer login ↗</strong></a> &nbsp; &nbsp;·&nbsp; &nbsp;
  <a href="https://pseudodev-omnify-demo.onrender.com/grid"><strong>Explore the 3D grid ↗</strong></a>
</p>

<table align="center">
<tr>
  <th><a href="#walkthrough">Walkthrough</a></th>
  <th><a href="#desks">14 desks</a></th>
  <th><a href="#models">Models</a></th>
  <th><a href="#architecture">Architecture</a></th>
  <th><a href="#setup">Setup</a></th>
  <th><a href="#team">Team</a></th>
</tr>
</table>

At **05:00**, a consumer reports a power cut in Demo Section 01. By **05:06**, four reports have arrived through three channels. Should the section manager send four crews or first check for a shared fault?

Omnify flags the possible outage, keeps each ticket traceable and shows the evidence to the officer. The officer decides what happens next. Customer care can follow the repair, and leadership can see where cases are stalling.

# Omnify 
-Consumer Grievance Intelligence for Electricity Distribution

**Odisha Energy Innovation Hackathon 2027 · Problem Statement 6**

Omnify turns structured electricity complaints into actionable recommendations: **what the complaint is, which office should handle it, how long resolution may take, and whether it needs urgent review.** It then supports the officer workflow from review and assignment through field work, verification, escalation and closure.
 
>
> **Human oversight:** Omnify is decision support. It does not dispatch crews, send messages, close cases or change utility records automatically.

## Walkthrough

**[Open the demo][home]** &nbsp;·&nbsp; Employee ID `TPCODL-10427` &nbsp;·&nbsp; Password `123`

Each role link opens the login page with that desk selected. Open roles in separate tabs to watch one ticket move between officers.

> [!NOTE]
> Everyone shares the same **100 fictional starting cases**. Use invented notes only. Render can take about a minute to wake up. A restart restores the starting cases and clears changes. There is no live utility connection.

<details open>
<summary><strong>01 &nbsp; Four calls, one possible outage</strong> &nbsp; · &nbsp; DEMO-003 to DEMO-006</summary>

1. Sign in as [Section Manager / JE][je] for **Demo Section 01**. Open **Outage signals**.
2. Inspect the group containing `DEMO-005`. Two Fuse Call Centre reports preceded the IVRS report. A Call Centre report followed at 05:06.
3. Compare the four records. Omnify flags a possible shared outage after three supply reports in the same section within ten minutes. The cause still needs field confirmation.

**Try the handoff** &nbsp; Assign an available case to the [Lineman][line]. Start the job, submit fictional findings, then return to **Verify repairs** on the JE desk.

</details>

<details>
<summary><strong>02 &nbsp; A disputed bill changes hands</strong> &nbsp; · &nbsp; DEMO-008</summary>

1. As [Customer Care Executive][care], find `DEMO-008` in **Track complaints**. The model suggests the Billing Group. Compare the median closure estimate of **37.7 hours** with the 90th percentile of **87.2 hours**.
2. Select **Accept** and give a fictional reason. In another tab, sign in as [Billing Officer][billing] for **Demo Division 02**. Open the case, choose **Start work** and record a note.
3. Reopen the complaint in Customer Care. Check the updated stage and the officer history. If someone has already reviewed the case, you can still inspect its history.

</details>

<details>
<summary><strong>03 &nbsp; A hazard takes priority over the prediction</strong> &nbsp; · &nbsp; DEMO-039</summary>

Open **Emergency triage** as [Customer Care Executive][care] and look for `DEMO-039`. The classifier favours a supply issue, but the consumer explicitly reported a hazard. That flag forces urgent review and blocks acceptance of the conflicting category.

Switch to [Safety Officer][safety] and find the same ID in **Alert register**. Acknowledging an alert and recording the safety check are separate actions. An outstanding check blocks closure.

</details>

<details>
<summary><strong>04 &nbsp; What reaches the CEO?</strong> &nbsp; · &nbsp; Executive overview</summary>

Sign in as [CEO][ceo]. Compare **Circle performance** and **Service risks**, then open **Decisions due**. Routine complaints stay with operational teams. Only cases escalated to the CEO enter this inbox, so an empty inbox is expected on a fresh start.

</details>

## What Omnify does

Omnichannel complaint intake-Omnify brings complaints from the 1912 call centre, WhatsApp, mobile application and web portal into one unified system. Each complaint is converted into a standardised record while preserving its original ID, source and timestamp, ensuring consistent processing across all channels. This enables centralised tracking, intelligent analysis and smoother complaint management.

| For every new complaint, Omnify provides | 
| --- | 
| **Complaint type and sub-type** (probabilities for seven types) 
| **Responsible office** (the group that should resolve it)
| **Resolution-time estimate** 
| **Deadline assessment**
| **Urgent-review flag** 
| **Plain-language explanation** 
| **Related reports in the same area and time window** 

The officer system adds:

- **14 role-based desks**, from Customer Care Executive and Lineman to Circle Head and CEO; territory and function access is enforced server-side.
- **Case workflow:** review or override, assign, acknowledge, submit completed work, verify and close, or return for more work.
- **Escalations:** role-based ladder with IST timers, checked by the server every ten seconds.
- **Executive view:** aggregate performance, risk and a “Decisions due” inbox.
- **Feedback:** officer reviews are saved for offline analysis; they do not automatically retrain models.

## How it works

### System architecture

```mermaid
flowchart LR
    subgraph Browser["Browser"]
        L["Landing page + 3D grid illustration"]
        C["Officer console - 14 role desks"]
    end

    subgraph Server["Node.js service (no web framework)"]
        H["HTTP + session auth<br/>src/server.mjs, console.mjs, auth.mjs"]
        W["Workflow, queue, escalation timers<br/>src/workflow.mjs, queue.mjs"]
        R["Related-report clustering<br/>src/related.mjs"]
    end

    subgraph ML["ml/runtime - inference"]
        A["artifact.mjs<br/>integrity-checked model loader"]
        M["model.mjs + trees.mjs<br/>features, tree scoring, recommend()"]
        P["calibration, policy, operations, sla<br/>v0.9 corrections, alert policy, deadlines"]
    end

    DB[("PostgreSQL<br/>PGlite locally, native PG when hosted")]
    ART[/".local/v09/model.json + report.json<br/>(trained model, not in git)"/]

    L --> C
    C <-->|"REST + cookie session"| H
    H --> W
    H --> R
    H --> M
    M --> A
    A --> ART
    M --> P
    W <--> DB
    H <--> DB
```


### Escalation ladder

```mermaid
flowchart LR
    subgraph Field["Field and technical cases"]
        direction LR
        F1["Lineman"] --> F2["Section Manager / JE"] --> F3["SDO (electrical)"]
    end
    subgraph Commercial["Billing and metering cases"]
        direction LR
        C1["Billing / Meter Officer"] --> C2["SDO - Commercial"]
    end
    F3 --> D["Divisional Manager"]
    C2 --> D
    D --> E["Circle Head"]
    E --> G1["Chief Operations"]
    E --> G2["Chief Commercial"]
    G1 --> CEO["CEO - Decisions due"]
    G2 --> CEO
```
## The Machine Learning

Omnify combines machine learning, operational rules and human oversight to turn incoming complaints into actionable recommendations.

- **Unified Intake:** Processes complaints from multiple channels while preserving their original IDs, timestamps and sources.

- **AI-Powered Predictions:** Identifies complaint categories, recommends the responsible office, estimates resolution time and flags potential emergencies.

- **SLA Monitoring:** Checks applicable response-time rules and highlights complaints that require priority attention.

- **Smart Workflow:** Supports assignment, acknowledgement, field updates, verification, closure and escalation across utility roles.

- **Human-in-the-Loop:** Allows officers to review or override recommendations, with decisions recorded for auditing and future model improvement.
  
### Results 

| Measure | Our Model |
| --- | ---: |
| Complaint-type accuracy | 66.40% |
| Complaint macro-F1 | 47.14% |
| Office accuracy | 98.65% |
| Office macro-F1 | 73.36% |
| Mean absolute resolution-time error | 89.61 h |
| Median absolute resolution-time error | 19.43 h |
| Estimate within 24 h of observed closure | 55.90% |
| Upper (P90) estimate coverage | 97.53% |
| Emergencies reaching urgent review | 143 of 225 (recall 63.56%) |
| Urgent-review precision | 3.30% |


## Desks

Choose a role to open its sign-in page. The server checks both the officer’s function and service area. The links below use the areas from the walkthrough.

| Responsibility | Open a desk | What to try |
| --- | --- | --- |
| Consumer service | [Customer Care Executive][care] | Review a prediction, correct its route or reopen a case. |
| Field operations | [Section Manager / JE][je] · [Lineman][line] | Investigate an outage, assign a job and verify a repair. |
| Commercial services | [Billing Officer][billing] · [Meter Officer][meter] | Refer a disputed reading for inspection and return findings. |
| Subdivision | [Sub-Divisional Officer][sdo] · [SDO – Commercial][sales] | Check dispatch delays or verify commercial work. |
| Regional oversight | [Divisional Manager][division] · [Circle Head][circle] | Compare territories and intervene on delayed work. |
| Safety and compliance | [Safety Officer][safety] · [Regulatory Officer][regulatory] | Check a hazard, record a finding or inspect model results. |
| Leadership | [Chief Operations][operations] · [Chief Commercial][commercial] · [CEO][ceo] | Compare service lines and respond to escalations. |

<details>
<summary><strong>Trace an escalation through the utility</strong></summary>

Escalation adds a supervisor while the assigned officer keeps ownership. A supervisor can acknowledge a case, give directions and clear the escalation. The server checks officer-set timers every ten seconds.

```mermaid
flowchart TD
    L["Lineman"] --> J["Section Manager / JE"]
    J --> S["Sub-Divisional Officer"]
    B["Billing or Meter Officer"] --> C["SDO – Commercial"]
    S --> D["Divisional Manager"]
    C --> D
    D --> H["Circle Head"]
    H -->|Field| O["Chief Operations"]
    H -->|Commercial| M["Chief Commercial"]
    O --> E["CEO · Decisions due"]
    M --> E
    classDef chief fill:#0c2441,stroke:#50dfda,color:#eeffff
    class H,E chief
```

[Read the escalation and closure rules](src/workflow.mjs)

</details>

## Models

The [training simulator](ml/train.py) generates **3,600 fictional examples** in memory. A separate seed and date range produce the [100 demo cases](data/complaints.json). The model uses registration time, channel, service area, tariff, rural or urban segment and recent reports. It has no complaint text or consumer history.

<details>
<summary><strong>How the decision engine scores each complaint</strong></summary>

| Officer question | How Omnify answers it |
| --- | --- |
| What happened? | CatBoost, LightGBM and XGBoost each score seven complaint types. Omnify averages the probabilities and runs a subtype model for the leading type. |
| Who should handle it? | A separate LightGBM model scores three offices. The desk highlights any disagreement with the usual route for that type. |
| Is it urgent? | An explicit hazard, an emergency prediction or an emergency risk above 23% triggers human review. |
| How long might it take? | Two models estimate median and 90th-percentile closure times. A billing model also checks delay risk. Demo deadlines are illustrative. |
| Can the officer use a draft? | Low confidence, unresolved risk, possible duplicates and conflicting routes can block a draft. Officers approve or correct the recommendation. |

[Tree scoring](ml/runtime/trees.mjs) · [Decision engine](ml/runtime/model.mjs) · [Outage and draft rules](ml/runtime/operations.mjs) · [Deadline checks](ml/runtime/sla.mjs)

</details>

<details>
<summary><strong>Inspect the 100-case simulation results</strong></summary>

These figures describe the synthetic exercise only. The [evaluator](ml/evaluation/evaluate.mjs) compares predictions with fictional outcomes after scoring. Changes to the shared workspace do not affect this report.

| Measure | Result |
| --- | ---: |
| Complaint type accuracy | 70% |
| Complaint type macro-F1 | 55.79% |
| Office accuracy | 83% |
| Office macro-F1 | 65.28% |
| Emergency recall | 5 of 5 |
| Alerts raised | 6, including 1 false alert |
| Mean absolute closure-time error | 10.42 hours |

Five positive examples are too few to establish real-world emergency performance. To inspect the report in the app, open [Regulatory Officer][regulatory] and select **Model validation**.

</details>

## Architecture

```mermaid
flowchart LR
    A["Officer dashboards"] <-->|HTTPS| B["Node.js API"]
    B --> C["Decision engine"]
    C --> D["Synthetic models"]
    B --> E["Case workflow"]
    E <-->|Shared updates| F[("PostgreSQL")]
    classDef front fill:#0c2441,stroke:#58d4ff,color:#f1fbff
    classDef logic fill:#07383f,stroke:#52ebd7,color:#edfffc
    class A,B front
    class C,E logic
```

<details>
<summary><strong>Explore the source by feature</strong></summary>

| Layer | Source | Responsibility |
| --- | --- | --- |
| Interface | [3D grid](web/grid.mjs) · [Menus](web/roles.mjs) · [Desks](web/desk.mjs) | Canvas, HTML, CSS and JavaScript render the grid and role-specific views. |
| API | [Server](src/server.mjs) · [Sessions](src/console.mjs) | Node.js handles requests and keeps role sessions separate across tabs. |
| Operations | [Workflow](src/workflow.mjs) · [Related reports](src/related.mjs) | Enforces assignments, territory, verification and escalation rules. |
| Storage | [Schema](src/schema.sql) · [Local](src/database.mjs) · [Hosted](src/hosted-db.mjs) | Local runs use in-memory PGlite. Render uses temporary PostgreSQL over a private Unix socket. |
| Machine learning | [Simulator](ml/train.py) · [Fitted trees](ml/synthetic.json) | Python trains the models. JavaScript runs inference on the server. |

</details>

## Setup

Use **Node.js 24** and npm. The fitted synthetic models are included. Cloning requires access to the private repository.

```sh
git clone https://github.com/aranavkumar/omnify-demo.git
cd omnify-demo
npm ci --ignore-scripts
npm test
npm start
```

Open [localhost on port 8790](http://127.0.0.1:8790/) with the [demo login](#walkthrough). To reset your local workspace, stop the server with Ctrl+C and run `npm start` again.

<details>
<summary><strong>Rebuild the synthetic models and cases</strong></summary>

Use Python 3.12. On macOS, install the OpenMP runtime with `brew install libomp` if needed. Run these commands from the repository root to replace the bundled synthetic models and cases.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r ml/requirements.txt
npm run train
npm test
```

Restart the server after rebuilding.

</details>

<details>
<summary><strong>Hosting and verification</strong></summary>

The [Render Blueprint](render.yaml) runs one free Node.js web service in Singapore. Render provides the hostname and port. The hosted app accepts writes from its HTTPS origin and uses secure session cookies. The shared sign-in is for demonstrations only.

Deploy code updates manually from `main`. The build runs [demo tests](test/demo.test.mjs) and [workflow tests](test/workflow.test.mjs) before startup. The [health endpoint](https://pseudodev-omnify-demo.onrender.com/health) reports the synthetic flag, starting case count and model version.

</details>

## Team

<table align="center">
<tr>
  <td align="center" width="280">
    <a href="https://github.com/aranavkumar"><img src="https://avatars.githubusercontent.com/u/276255672?v=4&amp;s=144" width="72" height="72" alt="Aranav Kumar"><br><strong>Aranav Kumar</strong><br>@aranavkumar</a><br>JIIT Noida
  </td>
  <td align="center" width="280">
    <a href="https://github.com/SwastiSinghal08"><img src="https://avatars.githubusercontent.com/u/97043185?v=4&amp;s=144" width="72" height="72" alt="Swasti Singhal"><br><strong>Swasti Singhal</strong><br>@SwastiSinghal08</a><br>IIT Jodhpur
  </td>
</tr>
</table>

<p align="center"><strong>PseudoDev</strong> &nbsp;·&nbsp; Application Z2G7-91QB &nbsp;·&nbsp; <a href="#walkthrough">Return to the walkthrough ↑</a></p>

[home]: https://pseudodev-omnify-demo.onrender.com/
[care]: https://pseudodev-omnify-demo.onrender.com/login?role=care
[je]: https://pseudodev-omnify-demo.onrender.com/login?role=je&area=0
[line]: https://pseudodev-omnify-demo.onrender.com/login?role=line&area=0
[billing]: https://pseudodev-omnify-demo.onrender.com/login?role=billing&area=5
[meter]: https://pseudodev-omnify-demo.onrender.com/login?role=meter&area=5
[safety]: https://pseudodev-omnify-demo.onrender.com/login?role=safety
[regulatory]: https://pseudodev-omnify-demo.onrender.com/login?role=regulatory
[sdo]: https://pseudodev-omnify-demo.onrender.com/login?role=sdo&area=0
[sales]: https://pseudodev-omnify-demo.onrender.com/login?role=sales&area=5
[division]: https://pseudodev-omnify-demo.onrender.com/login?role=division&area=5
[circle]: https://pseudodev-omnify-demo.onrender.com/login?role=circle&area=0
[operations]: https://pseudodev-omnify-demo.onrender.com/login?role=operations
[commercial]: https://pseudodev-omnify-demo.onrender.com/login?role=commercial
[ceo]: https://pseudodev-omnify-demo.onrender.com/login?role=ceo
