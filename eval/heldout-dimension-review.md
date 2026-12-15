# heldout.json: dimension labels for review

Labelled from `lib/dimensions.ts` only, then reviewed by the team before any run (one change: case 4 Razorpay 9 → 3). The pipeline and the eval were not run on this set. Only `dimension` fields were added: every text, entry, list and order is unchanged (checked by script).

## Not sure

| Case | List | Text | Chosen | Why / alternative |
| --- | --- | --- | --- | --- |
| 1 | confirm | timetable | 3 | 3 (users see it); could be 2 if read as a timetable page. |
| 3 | unclear | Instagram-style | 3 | 3 (feed/post functions implied); a reference can also mean 2 (scope) or 5 (look). |
| 3 | unclear | nothing fancy | 5 | 5 (look); could be 2/3 if it limits scope. |
| 4 | confirm | Shopify store | 1 | 1 (what to build); Shopify alone is a platform (9). |
| 4 | confirm | Razorpay | 3 | Changed 9 → 3 on review: "payment via Razorpay" is the payments feature; Shopify is the platform. |
| 6 | confirm | menu | 2 | 2 (a menu section/page); could be 3. |
| 6 | unclear | simple sa | 2 | 2 (scope); could be 5 (look). |
| 7 | unclear | automatically | 3 | 3 (auto-update function); could be 12. |
| 8 | confirm | logo | 1 | 1, with business cards and letterhead as 2. If the project type is 'branding kit', all three are 2. |
| 8 | confirm | 3 concepts | 2 | 2 (deliverable count); could be 12 (what counts as done). |
| 10 | confirm | Handover | 10 | 10 (dimension name says 'handover'); dimension 12 also mentions files handed over. |
| 11 | confirm | 10 blog posts | 2 | 2 (migration deliverable); could be 4 (content). |
| 12 | unclear | like Uber | 3 | 3 (functions implied); could be 2. |
| 13 | unclear | faster | 12 | 12 (no measurable target); could be 1 (the goal of the job). |
| 15 | unclear | usual features | 3 | 3; could be 2. |
| 16 | confirm | AWS | 10 | 10 ('host on our own AWS'); could be 9. |
| 16 | unclear | simple | 2 | 2 (scope); could be 5. |
| 17 | confirm | 8 YouTube videos | 2 | 2 (deliverable count); could be 1 (project type). No entry is labelled 1 in this case. |
| 17 | confirm | captions | 3 | 3; could be 2 or 12 (what is included). |
| 18 | confirm | banner | 2 | 2; could be 1 (project type). No entry is labelled 1 in this case. |
| 18 | confirm | homepage | 2 | 2; could be 1. |
| 20 | confirm | blog section | 2 | 2; could be 3. |
| 20 | confirm | Copy will be written by our marketing team | 4 | 4; could be 11 (responsibilities). |

## All entries

| Case | List | Text | Dimension id | Dimension name |
| --- | --- | --- | --- | --- |
| 1 | confirm | site | 1 | Project type & goal |
| 1 | confirm | timetable | 3 | Features & functionality |
| 1 | confirm | pay fees online | 3 | Features & functionality |
| 1 | confirm | 20k | 7 | Budget |
| 1 | unclear | asap | 6 | Deadline & milestones |
| 2 | confirm | website | 1 | Project type & goal |
| 2 | confirm | 6 pages | 2 | Deliverables (pages / screens / assets) |
| 2 | confirm | We'll share the content | 4 | Content ownership |
| 2 | confirm | 31st Jan 2027 | 6 | Deadline & milestones |
| 2 | unclear | professional | 5 | Design / brand direction |
| 3 | confirm | app | 1 | Project type & goal |
| 3 | unclear | Instagram-style | 3 | Features & functionality |
| 3 | unclear | by Friday | 6 | Deadline & milestones |
| 3 | unclear | nothing fancy | 5 | Design / brand direction |
| 4 | confirm | Shopify store | 1 | Project type & goal |
| 4 | confirm | 40 products | 2 | Deliverables (pages / screens / assets) |
| 4 | confirm | Razorpay | 3 | Features & functionality |
| 4 | confirm | 15 Feb | 6 | Deadline & milestones |
| 4 | confirm | Rs. 35,000 | 7 | Budget |
| 5 | confirm | landing page | 1 | Project type & goal |
| 5 | unclear | pop | 5 | Design / brand direction |
| 5 | unclear | quick | 6 | Deadline & milestones |
| 5 | unclear | cheap | 7 | Budget |
| 6 | confirm | website | 1 | Project type & goal |
| 6 | confirm | menu | 2 | Deliverables (pages / screens / assets) |
| 6 | confirm | table booking | 3 | Features & functionality |
| 6 | confirm | Photos main de dunga | 4 | Content ownership |
| 6 | confirm | 15k | 7 | Budget |
| 6 | unclear | simple sa | 2 | Deliverables (pages / screens / assets) |
| 7 | confirm | dashboard | 1 | Project type & goal |
| 7 | confirm | Google Sheets | 9 | Platform / tech constraints |
| 7 | confirm | in 3 weeks | 6 | Deadline & milestones |
| 7 | unclear | automatically | 3 | Features & functionality |
| 8 | confirm | logo | 1 | Project type & goal |
| 8 | confirm | business cards | 2 | Deliverables (pages / screens / assets) |
| 8 | confirm | letterhead | 2 | Deliverables (pages / screens / assets) |
| 8 | confirm | 3 concepts | 2 | Deliverables (pages / screens / assets) |
| 8 | unclear | modern | 5 | Design / brand direction |
| 8 | unclear | minimal | 5 | Design / brand direction |
| 9 | confirm | website | 1 | Project type & goal |
| 9 | confirm | donate | 3 | Features & functionality |
| 9 | confirm | sign up | 3 | Features & functionality |
| 9 | confirm | 1 March 2027 | 6 | Deadline & milestones |
| 9 | unclear | no budget right now | 7 | Budget |
| 10 | confirm | redesign | 1 | Project type & goal |
| 10 | confirm | 5 screens | 2 | Deliverables (pages / screens / assets) |
| 10 | confirm | Figma | 9 | Platform / tech constraints |
| 10 | confirm | Brand guidelines | 5 | Design / brand direction |
| 10 | confirm | Handover | 10 | Hosting, domain & handover |
| 11 | confirm | wordpress | 9 | Platform / tech constraints |
| 11 | confirm | blog | 1 | Project type & goal |
| 11 | confirm | domain | 10 | Hosting, domain & handover |
| 11 | confirm | 10 blog posts | 2 | Deliverables (pages / screens / assets) |
| 12 | confirm | mobile app | 1 | Project type & goal |
| 12 | confirm | Android | 9 | Platform / tech constraints |
| 12 | confirm | in 2 months | 6 | Deadline & milestones |
| 12 | unclear | like Uber | 3 | Features & functionality |
| 12 | unclear | flexible | 7 | Budget |
| 13 | confirm | website | 1 | Project type & goal |
| 13 | confirm | Wix | 9 | Platform / tech constraints |
| 13 | unclear | faster | 12 | Definition of done & revisions |
| 14 | confirm | Chatbot | 1 | Project type & goal |
| 14 | confirm | WhatsApp | 9 | Platform / tech constraints |
| 14 | confirm | book appointments | 3 | Features & functionality |
| 14 | confirm | 10/01/2027 | 6 | Deadline & milestones |
| 15 | confirm | e-commerce website | 1 | Project type & goal |
| 15 | unclear | usual features | 3 | Features & functionality |
| 15 | unclear | ASAP | 6 | Deadline & milestones |
| 16 | confirm | web app | 1 | Project type & goal |
| 16 | confirm | login | 3 | Features & functionality |
| 16 | confirm | kanban board | 3 | Features & functionality |
| 16 | confirm | email reminders | 3 | Features & functionality |
| 16 | confirm | AWS | 10 | Hosting, domain & handover |
| 16 | unclear | simple | 2 | Deliverables (pages / screens / assets) |
| 16 | unclear | sometime next quarter | 6 | Deadline & milestones |
| 17 | confirm | 8 YouTube videos | 2 | Deliverables (pages / screens / assets) |
| 17 | confirm | captions | 3 | Features & functionality |
| 17 | confirm | ₹2,000 | 7 | Budget |
| 18 | confirm | banner | 2 | Deliverables (pages / screens / assets) |
| 18 | confirm | homepage | 2 | Deliverables (pages / screens / assets) |
| 19 | confirm | portfolio website | 1 | Project type & goal |
| 19 | confirm | $500 | 7 | Budget |
| 19 | confirm | within 10 days | 6 | Deadline & milestones |
| 19 | confirm | I'll send my resume and project photos | 4 | Content ownership |
| 19 | unclear | premium | 5 | Design / brand direction |
| 20 | confirm | React | 9 | Platform / tech constraints |
| 20 | confirm | blog section | 2 | Deliverables (pages / screens / assets) |
| 20 | confirm | newsletter signup | 3 | Features & functionality |
| 20 | confirm | Mailchimp | 9 | Platform / tech constraints |
| 20 | confirm | Copy will be written by our marketing team | 4 | Content ownership |
