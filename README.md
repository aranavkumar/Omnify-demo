# Omnify · PseudoDev

**PS6 · Consumer Grievance Intelligence System**

Follow a fictional electricity complaint from a customer care desk to the officer who handles it. Omnify starts with **100 synthetic complaints** across 16 fictional sections. Each of the 14 roles has its own dashboard, and officers working in separate tabs see the same case updates.

## Run locally

Use Node.js 24 and npm. The fitted demo models are included.

```sh
git clone https://github.com/aranavkumar/omnify-demo.git
cd omnify-demo
npm ci --ignore-scripts
npm start
```

Open [Omnify on localhost](http://127.0.0.1:8790/) and choose **Employee login**. Use the shared demo ID `TPCODL-10427` and password `123`, then select a role.

By default the server listens on the local computer only. Use fictional information in every field, including notes. Stop the server with Ctrl+C and run `npm start` again to restore the original 100 cases. Refreshing a tab preserves changes while the server is running.

## Hosted demo

[The Render Blueprint](render.yaml) runs one free Node.js web service in Singapore. Render supplies the public hostname and port. The app accepts changes only from the matching HTTPS origin. The build runs the tests before startup. Deploy updates manually from the main branch.

Everyone with the hosted link uses the same temporary workspace. Keep all notes fictional. If the service sleeps or restarts, sign in again to start with the original cases. Allow about a minute for the first visit after a period of inactivity.

## Try a handoff

1. Sign in as **Customer Care Executive**. Search for `DEMO-008` and open the complaint. Review the proposed billing route, select **Accept** and save a fictional reason.
2. Choose **Open another role** and sign in as **Billing Officer**. Check that **Demo Division 02** is selected. Open `DEMO-008`, choose **Start work** and add a note.
3. Return to Customer Care and reopen the case details to see the billing update. Try **CEO** for a comparison across circles and the executive decisions inbox.

For a second scenario, use **Emergency triage** to inspect an alert. The **Regulatory Officer** can view model results on the original 100 fictional cases.

## What runs in this demo

- [The simulator and training script](ml/train.py) generate 3,600 temporary training examples in memory. A different random seed and date range produce [the 100 demo complaints](data/complaints.json). All identifiers, service areas and outcomes are fictional.
- [The model file](ml/synthetic.json) contains trees fitted only on the simulated training examples. CatBoost, LightGBM and XGBoost vote through averaged class probabilities. Additional LightGBM models estimate subtype, office, emergency risk, resolution times and billing delay risk.
- [The decision engine](ml/runtime/model.mjs) scores intake fields, checks recent reports in the same section and flags possible outages. Officers review suggestions. Expected outcomes are used only for [evaluation](ml/evaluation/evaluate.mjs).
- [The workflow service](src/workflow.mjs) applies role and area restrictions and records actions in a temporary database. Local runs use in-memory PGlite. Render runs native PostgreSQL on a private Unix socket to fit the free instance’s memory limit. No external database, DISCOM connection, private training weights or utility records are required.

Scores describe this simulation only. The time limits are illustrative. The shared login is intended for synthetic demonstrations only.

## Verify or rebuild

Run `npm test` to check the dataset, model inputs, permissions, handoffs, escalation and restart behavior.

To regenerate the bundled model and dataset, use Python 3.12 in a virtual environment. On macOS, install the OpenMP runtime with `brew install libomp` if needed.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r ml/requirements.txt
npm run train
npm test
```

Restart the server after rebuilding.
