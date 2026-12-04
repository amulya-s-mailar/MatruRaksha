/**
 * Development seed — SYNTHETIC DATA ONLY. No real patients, health workers, hospitals or phone numbers.
 *
 * Safety: every demo phone number starts with "1", which is NOT a valid Indian mobile prefix (6-9).
 * The SMS paths validate numbers, so a demo SOS can never text a real person — such attempts are
 * recorded as FAILED with reason "invalid_number". Add your own real test contacts to try real SMS.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { assessRisk } from '@matruraksha/risk-engine';
import { CONSENT_VERSION, eddFromLmp, nextPmsmaDate, toDateOnly, type SymptomCode } from '@matruraksha/shared';

const prisma = new PrismaClient();
const DAY = 86400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const dateOnly = (d: Date) => toDateOnly(d);
const DISTRICT = 'Demo District';

async function main() {
  if (await prisma.user.findUnique({ where: { phone: '1000000001' } })) {
    console.log('Seed data already present — skipping. Run `npm run db:reset -w @matruraksha/backend` for a fresh database.');
    return;
  }
  const hash = (p: string) => bcrypt.hashSync(p, 10);

  await prisma.user.create({ data: { phone: '1000000001', name: 'Demo Administrator', passwordHash: hash('Admin@12345'), role: 'ADMIN', status: 'ACTIVE', preferredLanguage: 'en' } });

  const ashaA = await prisma.user.create({
    data: {
      phone: '1000000002', name: 'Demo ASHA Kavya', passwordHash: hash('Asha@12345'), role: 'ASHA', status: 'ACTIVE', preferredLanguage: 'kn',
      ashaWorker: { create: { ashaCode: 'ASHA-DEMO-01', village: 'Demo Halli', district: DISTRICT, subCentre: 'Demo Sub-centre 1', phc: 'Demo PHC' } },
    },
    include: { ashaWorker: true },
  });
  const ashaB = await prisma.user.create({
    data: {
      phone: '1000000003', name: 'Demo ASHA Roopa', passwordHash: hash('Asha@12345'), role: 'ASHA', status: 'ACTIVE', preferredLanguage: 'en',
      ashaWorker: { create: { ashaCode: 'ASHA-DEMO-02', village: 'Demo Pura', district: DISTRICT, subCentre: 'Demo Sub-centre 2', phc: 'Demo PHC' } },
    },
    include: { ashaWorker: true },
  });
  await prisma.user.create({
    data: {
      phone: '1000000004', name: 'Demo ASHA (pending approval)', passwordHash: hash('Asha@12345'), role: 'ASHA', status: 'PENDING',
      ashaWorker: { create: { ashaCode: 'ASHA-DEMO-03', village: 'Demo Kere', district: DISTRICT } },
    },
  });

  // Synthetic facilities near Mysuru, Karnataka, for realistic map placement. Names are clearly fictional.
  const hospitals = [
    { name: 'Demo Primary Health Centre (synthetic)', type: 'PHC', village: 'Demo Halli', latitude: 12.3375, longitude: 76.6194, has24x7: true, hasBloodBank: false, hasCEmONC: false },
    { name: 'Demo Community Health Centre (synthetic)', type: 'CHC', village: 'Demo Pura', latitude: 12.3052, longitude: 76.6551, has24x7: true, hasBloodBank: false, hasCEmONC: true },
    { name: 'Demo District Hospital (synthetic)', type: 'DISTRICT_HOSPITAL', village: null, latitude: 12.3108, longitude: 76.6521, has24x7: true, hasBloodBank: true, hasCEmONC: true },
    { name: 'Demo Sub-centre 1 (synthetic)', type: 'SUB_CENTRE', village: 'Demo Halli', latitude: 12.3501, longitude: 76.6002, has24x7: false, hasBloodBank: false, hasCEmONC: false },
  ];
  const createdHospitals = [];
  for (const h of hospitals) {
    createdHospitals.push(await prisma.hospital.create({ data: { ...h, district: DISTRICT, address: `${h.village ?? 'Demo Town'}, ${DISTRICT}`, phone: null } }));
  }

  const mothers = [
    { phone: '1000000011', name: 'Demo Lakshmi', village: 'Demo Halli', asha: ashaA.ashaWorker!.id, lmpDaysAgo: 30 * 7, age: 24, symptoms: [] as SymptomCode[], bp: [118, 76] },
    { phone: '1000000012', name: 'Demo Savitha', village: 'Demo Halli', asha: ashaA.ashaWorker!.id, lmpDaysAgo: 34 * 7, age: 29, symptoms: ['SWELLING_FACE_HANDS', 'HEADACHE'] as SymptomCode[], bp: [148, 96] },
    { phone: '1000000013', name: 'Demo Geetha', village: 'Demo Halli', asha: ashaA.ashaWorker!.id, lmpDaysAgo: 18 * 7, age: 21, symptoms: ['FEVER'] as SymptomCode[], bp: null },
    { phone: '1000000014', name: 'Demo Pavithra', village: 'Demo Pura', asha: ashaB.ashaWorker!.id, lmpDaysAgo: 12 * 7, age: 26, symptoms: [] as SymptomCode[], bp: null },
    { phone: '1000000015', name: 'Demo Shobha', village: 'Demo Kere', asha: null, lmpDaysAgo: 22 * 7, age: 31, symptoms: [] as SymptomCode[], bp: null },
  ];

  let n = 0;
  for (const m of mothers) {
    n++;
    const lmp = dateOnly(daysAgo(m.lmpDaysAgo));
    const user = await prisma.user.create({
      data: {
        phone: m.phone, name: m.name, passwordHash: hash('Mother@123'), role: 'MOTHER', status: 'ACTIVE', preferredLanguage: n % 2 ? 'kn' : 'en',
        patient: {
          create: {
            patientCode: `MR-DEMO${String(n).padStart(2, '0')}`, name: m.name, age: m.age, phone: m.phone, village: m.village, district: DISTRICT,
            assignedAshaId: m.asha, consentDataProcessing: true, consentSms: true, consentGivenAt: daysAgo(m.lmpDaysAgo - 40), consentVersion: CONSENT_VERSION,
          },
        },
      },
      include: { patient: true },
    });
    const patient = user.patient!;
    const pregnancyId = randomUUID();
    await prisma.pregnancy.create({ data: { id: pregnancyId, patientId: patient.id, lmpDate: lmp, eddDate: eddFromLmp(lmp), gravida: 1 + (n % 3), para: n % 3, status: 'ACTIVE' } });

    await prisma.familyContact.createMany({
      data: [
        { id: randomUUID(), patientId: patient.id, name: `Demo Husband ${n}`, relation: 'HUSBAND', phone: `10000001${String(n).padStart(2, '0')}`, isPrimary: true, notifyOnSos: true },
        { id: randomUUID(), patientId: patient.id, name: `Demo Mother ${n}`, relation: 'MOTHER', phone: `10000002${String(n).padStart(2, '0')}`, isPrimary: false, notifyOnSos: true },
      ],
    });

    // A synthetic check-in assessed by the real rule engine.
    const symptoms = Object.fromEntries(m.symptoms.map((s) => [s, true])) as Partial<Record<SymptomCode, boolean>>;
    const observations = m.bp ? { bpSystolic: m.bp[0], bpDiastolic: m.bp[1] } : {};
    const result = assessRisk({ symptoms, observations, medicinesTaken: true, checkupAttended: true });
    const checkinId = randomUUID();
    const recordedAt = daysAgo(2);
    await prisma.healthCheckin.create({
      data: {
        id: checkinId, patientId: patient.id, pregnancyId, submittedById: user.id, source: 'MOTHER_APP', language: 'kn',
        pregnancyWeek: Math.floor(m.lmpDaysAgo / 7) - 0, medicinesTaken: true, checkupAttended: true, transcriptConfirmed: false, recordedAt,
        symptoms: { create: m.symptoms.map((code) => ({ code, present: true, inputMethod: 'PICTURE' })) },
      },
    });
    if (m.bp) {
      await prisma.healthObservation.createMany({
        data: [
          { patientId: patient.id, checkinId, type: 'BP_SYSTOLIC', value: m.bp[0]!, unit: 'mmHg', recordedById: user.id, recordedAt },
          { patientId: patient.id, checkinId, type: 'BP_DIASTOLIC', value: m.bp[1]!, unit: 'mmHg', recordedById: user.id, recordedAt },
        ],
      });
    }
    await prisma.riskAssessment.create({
      data: {
        patientId: patient.id, checkinId, level: result.level, detectedSigns: JSON.stringify(result.detectedSigns), reasons: JSON.stringify(result.reasons),
        followUps: JSON.stringify(result.followUps), recommendedAction: result.recommendedAction, ruleSetVersion: result.ruleSetVersion,
        escalationStatus: result.escalation === 'NONE' ? 'NOT_REQUIRED' : m.asha ? 'NOTIFIED' : 'PENDING', assessedAt: recordedAt,
      },
    });
    await prisma.patient.update({ where: { id: patient.id }, data: { latestRiskLevel: result.level } });

    // Daily IFA reminder at 08:00 IST (02:30 UTC) and next PMSMA day.
    const tomorrow8 = new Date(Date.now() + DAY);
    tomorrow8.setUTCHours(2, 30, 0, 0);
    await prisma.medicineReminder.create({
      data: { id: randomUUID(), patientId: patient.id, type: 'IFA', title: 'IFA tablet', scheduleType: 'DAILY', timeOfDay: '08:00', startDate: dateOnly(daysAgo(30)), nextDueAt: tomorrow8, status: 'ACTIVE', createdById: user.id },
    });
    const pmsma = nextPmsmaDate();
    const pmsmaAt = new Date(`${pmsma}T04:30:00Z`); // 10:00 IST
    await prisma.medicineReminder.create({
      data: { id: randomUUID(), patientId: patient.id, type: 'PMSMA', title: 'PMSMA check-up', scheduleType: 'ONCE', timeOfDay: '10:00', startDate: pmsma, nextDueAt: pmsmaAt, status: 'ACTIVE', createdById: user.id },
    });
    await prisma.pMSMAVisit.create({ data: { id: randomUUID(), patientId: patient.id, scheduledDate: pmsma, facility: createdHospitals[1]!.name, status: 'SCHEDULED' } });

    await prisma.aNCVisit.createMany({
      data: [
        { id: randomUUID(), patientId: patient.id, visitNumber: 1, scheduledDate: dateOnly(daysAgo(m.lmpDaysAgo - 70)), completedDate: dateOnly(daysAgo(m.lmpDaysAgo - 70)), facility: createdHospitals[0]!.name, status: 'COMPLETED' },
        { id: randomUUID(), patientId: patient.id, visitNumber: 2, scheduledDate: dateOnly(new Date(Date.now() + 10 * DAY)), facility: createdHospitals[0]!.name, status: 'SCHEDULED' },
      ],
    });
    await prisma.vaccination.createMany({
      data: [
        { id: randomUUID(), patientId: patient.id, vaccine: 'TD1', dueDate: dateOnly(daysAgo(m.lmpDaysAgo - 60)), givenDate: dateOnly(daysAgo(m.lmpDaysAgo - 60)), status: 'COMPLETED' },
        { id: randomUUID(), patientId: patient.id, vaccine: 'TD2', dueDate: dateOnly(daysAgo(m.lmpDaysAgo - 88)), status: m.lmpDaysAgo > 120 ? 'COMPLETED' : 'SCHEDULED', givenDate: m.lmpDaysAgo > 120 ? dateOnly(daysAgo(m.lmpDaysAgo - 88)) : null },
      ],
    });

    if (m.asha) {
      await prisma.aSHAVisit.create({
        data: {
          id: randomUUID(), patientId: patient.id, ashaId: m.asha, visitDate: daysAgo(10), visitType: 'HOME', observations: 'Routine home visit (synthetic record).',
          ifaTabletsGiven: 30, ifaAdherence: 'GOOD', nextVisitDate: dateOnly(new Date(Date.now() + (n % 2 ? 3 : 20) * DAY)), riskLevel: result.level,
        },
      });
    }
  }

  console.log('Seeded synthetic demo data:');
  console.log('  Admin   1000000001 / Admin@12345');
  console.log('  ASHA    1000000002 / Asha@12345   (Demo Halli, 3 patients)');
  console.log('  ASHA    1000000003 / Asha@12345   (Demo Pura, 1 patient)');
  console.log('  ASHA    1000000004 / Asha@12345   (PENDING approval)');
  console.log('  Mothers 1000000011..1000000015 / Mother@123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
