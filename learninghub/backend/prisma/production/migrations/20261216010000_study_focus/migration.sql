BEGIN;
SET LOCAL TIME ZONE 'UTC';
-- CreateTable
CREATE TABLE "study_items" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "takeaway" TEXT,
    "source" TEXT,
    "url" TEXT,
    "practiceId" TEXT,
    "eventAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "study_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_saves" (
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_saves_pkey" PRIMARY KEY ("userId","itemId")
);

-- CreateIndex
CREATE INDEX "study_items_kind_examId_archived_publishedAt_id_idx" ON "study_items"("kind", "examId", "archived", "publishedAt" DESC, "id");

-- CreateIndex
CREATE INDEX "study_saves_itemId_idx" ON "study_saves"("itemId");

-- AddForeignKey
ALTER TABLE "study_items" ADD CONSTRAINT "study_items_examId_fkey" FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_saves" ADD CONSTRAINT "study_saves_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_saves" ADD CONSTRAINT "study_saves_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "study_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Use slugs rather than environment-specific IDs. Do not assign existing
-- unclassified or student-generated content to an exam.
INSERT INTO exams (id,"countryId",name,slug,"updatedAt")
SELECT 'study-'||x.slug,c.id,x.name,x.slug,now()
FROM countries c CROSS JOIN (VALUES
 ('bca','BCA'),('bsc-agriculture','B.Sc. Agriculture')
) x(slug,name) WHERE c.code='IN' ON CONFLICT (slug) DO NOTHING;

INSERT INTO subjects (id,"examId",name,slug,"updatedAt")
SELECT 'subject-'||x.slug,e.id,x.name,x.slug,now()
FROM (VALUES ('bca','bca-computing','Computer Architecture'),('bsc-agriculture','agri-soil','Soil Science')) x(path,slug,name)
JOIN exams e ON e.slug=x.path ON CONFLICT (slug) DO NOTHING;

CREATE TEMP TABLE new_practice (unit text PRIMARY KEY,subject text,title text) ON COMMIT DROP;
INSERT INTO new_practice VALUES
 ('pipeline','bca-computing','BCA · Pipeline timing'),
 ('soil','agri-soil','Agriculture · Soil physical properties'),
 ('motion','neet-physics','NEET · Straight-line motion'),
 ('derivative','bitsat-mathematics','BITSAT · Derivatives'),
 ('function','cbse-12-mathematics','CBSE · Relations and functions'),
 ('waves','jee-adv-physics','JEE Advanced · Wave interference');

INSERT INTO topics (id,"subjectId",name,slug,"updatedAt")
SELECT 'study-topic-'||p.unit,s.id,p.title,'study-'||p.unit,now()
FROM new_practice p JOIN subjects s ON s.slug=p.subject;

INSERT INTO tests(id,"examId",title,description,"timeLimit",mode,difficulty,"totalMarks","updatedAt")
SELECT 'practice-'||p.unit,s."examId",p.title,'Three questions with worked explanations. Review your answers after submission.',5,'PRACTICE','MEDIUM',3,now()
FROM new_practice p JOIN subjects s ON s.slug=p.subject;

INSERT INTO test_sections(id,"testId",title,"durationMinutes","maxQuestionsToAttempt","sectionType","updatedAt")
SELECT 'section-'||unit,'practice-'||unit,title,5,3,'COMPULSORY',now() FROM new_practice;

CREATE TEMP TABLE new_questions (unit text,number integer,prompt text,choices text[],correct integer,reason text,PRIMARY KEY(unit,number)) ON COMMIT DROP;
INSERT INTO new_questions VALUES
('pipeline',1,'An ideal five-stage pipeline processes 12 instructions. How many clock cycles are required?',ARRAY['12','16','17','60'],2,'The first result needs five cycles. The remaining eleven each take one more, giving 16.'),
('pipeline',2,'Which measure improves when independent instructions overlap?',ARRAY['Cache capacity','Word length','Throughput','Register width'],3,'Throughput counts completed instructions per unit time. Overlap increases this rate.'),
('pipeline',3,'An instruction needs a previous result that is not ready. Which hazard is this?',ARRAY['Data','Control','Clock skew','Capacity'],1,'This read-after-write dependence can force a stall or require forwarding.'),
('soil',1,'A dry soil core weighs 260 g and occupies 200 cubic centimetres including pores. What is its bulk density in g/cm³?',ARRAY['0.77','2.60','1.30','1.00'],3,'Divide oven-dry mass by the total core volume. 260 / 200 = 1.30 g/cm³.'),
('soil',2,'Bulk density is 1.25 and particle density is 2.50 g/cm³. What is the porosity?',ARRAY['25%','50%','75%','100%'],2,'The solid fraction is 1.25 / 2.50 = 0.5. The remaining 0.5 is pore space.'),
('soil',3,'A dry soil sample is compressed without any loss of solids. What happens to its bulk density?',ARRAY['It decreases','It stays fixed','It becomes zero','It increases'],4,'The same dry mass occupies a smaller total volume.'),
('motion',1,'A body starts from rest and accelerates uniformly at 3 m/s² for 4 s. Find its final speed.',ARRAY['12 m/s','6 m/s','24 m/s','7 m/s'],1,'Use v = u + at. Here 0 + 3 × 4 = 12 m/s.'),
('motion',2,'Which quantity is the signed area under a velocity versus time graph?',ARRAY['Force','Speed','Displacement','Acceleration'],3,'Integrating velocity over a time interval gives the change in position.'),
('motion',3,'A runner travels 30 m east then 10 m west. Find the magnitude of displacement.',ARRAY['40 m','20 m','30 m','10 m'],2,'Opposite directions have opposite signs. The net change is 30 − 10 = 20 m east.'),
('derivative',1,'Find the slope of y = x³ at x = 2.',ARRAY['4','6','8','12'],4,'The derivative is 3x². At 2 this is 12.'),
('derivative',2,'Differentiate (2x + 1)² with respect to x.',ARRAY['2(2x + 1)','4(2x + 1)','4x','2x + 1'],2,'Multiply the outer derivative 2(2x + 1) by the inner derivative 2.'),
('derivative',3,'What is the derivative of a constant function?',ARRAY['0','1','The constant','Undefined'],1,'A horizontal line has zero slope everywhere.'),
('function',1,'For f(x) = 2x + 1 and g(x) = x², find f(g(3)).',ARRAY['49','13','19','36'],3,'First g(3) = 9, then f(9) = 19.'),
('function',2,'Which function from the real numbers to the real numbers is one-to-one?',ARRAY['x²','|x|','sin x','3x − 2'],4,'A nonzero linear slope gives different outputs for different inputs.'),
('function',3,'How many ordered pairs are in A × B if A has 3 elements and B has 5?',ARRAY['8','15','25','125'],2,'Each of the three choices from A pairs with all five choices from B.'),
('waves',1,'Two equal coherent waves arrive in phase. Each alone gives intensity I. What is the combined intensity?',ARRAY['I','2I','4I','0'],3,'The amplitude doubles. Intensity scales as the square of amplitude.'),
('waves',2,'Two initially in-phase monochromatic waves travel in the same medium. Which path difference produces a minimum?',ARRAY['Half a wavelength','One wavelength','Zero','Two wavelengths'],1,'Half a wavelength produces a phase difference of π.'),
('waves',3,'In a double-slit experiment, doubling only the slit separation makes the fringe spacing what fraction of the original?',ARRAY['2','1/2','1/4','4'],2,'For small angles fringe spacing is λD/d. Doubling d halves the spacing.');

INSERT INTO questions (id,"testId","sectionId","topicId",text,points,"order",explanation)
SELECT unit||'-q'||number,'practice-'||unit,'section-'||unit,'study-topic-'||unit,prompt,1,number,reason FROM new_questions;
INSERT INTO options (id,"questionId",text,"isCorrect","order")
SELECT unit||'-q'||number||'-o'||n,unit||'-q'||number,choice,n=correct,n FROM new_questions
CROSS JOIN LATERAL unnest(choices) WITH ORDINALITY AS opt(choice,n);

-- Short, original lessons. Each example is followed by an existing graded set.
INSERT INTO study_items (id,kind,"examId",title,summary,detail,takeaway,"practiceId")
SELECT 'lesson-'||x.slug,'lesson',e.id,x.title,x.summary,x.detail,x.tip,x.practice
FROM (VALUES
('bca','How instruction pipelines work','A pipeline overlaps the stages of different instructions. Once full, an ideal single-issue pipeline completes one instruction per cycle.','In a five-stage pipeline the first instruction finishes at cycle 5. Eight instructions finish at cycle 12, compared with 40 cycles without overlap. Two stall cycles would raise the total to 14.','For k stages and n instructions, count k + n − 1 cycles, then add any stalls.','practice-pipeline'),
('bsc-agriculture','Bulk density and pore space','Bulk density uses oven-dry mass divided by total volume, including pores. Particle density uses only the volume of the solids.','A 100 cm³ core contains 135 g of dry soil. Bulk density is 1.35 g/cm³. With particle density 2.70 g/cm³, solids occupy half the core and pores occupy the other half.','Porosity (%) = 100 × (1 − bulk density / particle density). Use the same units for both densities.','practice-soil'),
('neet-ug','Read a velocity graph','Slope gives acceleration. Signed area between the graph and time axis gives displacement. Below the time axis, the area is negative.','At a steady 4 m/s for three seconds you move 12 m. At −2 m/s for the next two seconds you move back 4 m. Total distance is 16 m and displacement is 8 m.','With constant acceleration, v = u + at. Add absolute areas for distance and signed areas for displacement.','practice-motion'),
('bitsat','Derivatives and the chain rule','The derivative measures instantaneous change. Use the power rule for x raised to a constant power and the chain rule for a nested expression.','For y = (3x + 2)² the outer derivative gives 2(3x + 2). Multiply by the inner derivative 3 to obtain 6(3x + 2). At x = 1 the slope is 30.','Differentiate the outside, keep the inside, then multiply by the derivative of the inside.','practice-derivative'),
('cbse-class-12','Composing two functions','A function assigns exactly one output to each input. Composition takes the output of one function and feeds it into another.','If f(x) = x + 2 and g(x) = x², then f(g(3)) = 11, while g(f(3)) = 25. The order matters.','Work from the innermost brackets outwards. Check that each output is a valid input for the next function.','practice-function'),
('jee-advanced','Interference and intensity','Coherent waves have a stable phase relationship. At a point of constructive interference their amplitudes add. Intensity is proportional to amplitude squared.','Two waves with amplitudes 2 and 1 give a maximum amplitude of 3 and a minimum of 1. The ratio of maximum to minimum intensity is 9 to 1.','For initially in-phase waves, whole wavelengths of path difference give maxima. Half-integer wavelengths give minima.','practice-waves'),
('jee-main','Rolling without slipping','A rolling disc has both translational and rotational kinetic energy. For pure rolling, its centre moves at speed v = ωR.','A solid disc of mass m has moment of inertia mR²/2 about its central axis. Total kinetic energy is mv²/2 + mv²/4 = 3mv²/4. A vertical drop h from rest gives v² = 4gh/3 if no energy is lost.','For an incline of angle θ, acceleration is g sin θ divided by (1 + I/(mR²)).','course-jee-mechanics-speed'),
('gate-cse','Solve divide-and-conquer recurrences','A recursion tree shows how work is distributed across levels. Count the subproblems and multiply by the work per subproblem.','For T(n) = 2T(n/2) + n, level one has two calls doing n/2 work each. Each level costs n. There are log₂ n splitting levels for a power of two, giving Θ(n log n).','Compare the cost of a whole level with the next one before summing the tree.','course-gate-algorithms-2026'),
('dsa-software-engineering','Expected and worst-case lookup','A skip list stores sorted elements on a base level. Randomly promoted nodes create shortcuts across upper levels.','Searching for 47, a shortcut may move from 10 to 40. If the next shortcut is 60, descend and finish the search at a finer level. With no useful shortcuts the whole base list may be scanned.','Independent random promotion gives expected logarithmic lookup. The worst case is linear.','course-dsa-mastery-401')
) x(slug,title,summary,detail,tip,practice) JOIN exams e ON e.slug=x.slug;

-- Curated source links and local publications, not an automated result service.
INSERT INTO study_items(id,kind,"examId",title,summary,detail,source,url,"eventAt")
SELECT 'notice-'||x.slug,'notice',e.id,x.title,x.summary,x.detail,x.source,x.url,x.event_at::timestamp
FROM (VALUES
('jee-advanced','JEE Advanced 2027 exam date','The exam is scheduled for Sunday, 23 May 2027.','Check the official schedule for paper timings, reporting instructions and any changes before making travel plans.','JEE Advanced','https://jeeadv.ac.in/','2027-05-23 00:00:00'),
('jee-main','JEE Main 2027 Session 1 notices','NTA has posted guidance on application corrections and submitting a fresh form.','Read the correction notice for the eligible fields and dates. Use the candidate portal linked by NTA to check your application.','National Testing Agency','https://jeemain.nta.nic.in/',NULL),
('gate-cse','Review the GATE 2027 syllabus','The exam organiser has published revised syllabi and mock test links.','Choose the CS paper in the official syllabus list. Compare it with your topic checklist before scheduling practice.','GATE 2027 · IIT Madras','https://gate2027.iitm.ac.in/',NULL),
('bitsat','BITSAT admission information','Find the admission calendar, instructions and published cut-offs.','Select the correct admission year before comparing cut-offs. A previous score does not guarantee admission.','BITS Pilani','https://admissions.bits-pilani.ac.in/',NULL),
('cbse-class-12','Class 12 board announcements','Use the CBSE portal to check circulars, date sheets and examination instructions.','Match your class and subject codes with the official document before adding dates to your calendar.','CBSE','https://www.cbse.gov.in/',NULL),
('neet-ug','NEET UG public notices','Check the official NEET portal for the latest examination notices and information bulletins.','Check the session year on each notice. Open the official candidate portal for personal application details.','National Testing Agency','https://neet.nta.nic.in/',NULL),
('bsc-agriculture','Agriculture education notices','Find agricultural education and student announcements on the ICAR portal.','Check eligibility and the issuing institute on the original announcement. Your university publishes its own semester dates.','ICAR','https://icar.org.in/',NULL)
) x(slug,title,summary,detail,source,url,event_at) JOIN exams e ON e.slug=x.slug;

INSERT INTO study_items(id,kind,"examId",title,summary,detail,source,url)
SELECT 'release-'||e.slug,'notice',e.id,'New lesson · '||i.title,i.summary,'Open the worked example and check your understanding in Tests A+.','LearningHub','/library?lesson='||i.id
FROM study_items i JOIN exams e ON e.id=i."examId" WHERE i.kind='lesson';

CREATE TABLE "course_interests" (
 "userId" TEXT NOT NULL REFERENCES "users"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "itemId" TEXT NOT NULL REFERENCES "study_items"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("userId", "itemId")
);
CREATE INDEX "course_interests_itemId_idx" ON "course_interests"("itemId");
COMMIT;
