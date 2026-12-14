/**
 * Students never see evaluation results — not their own marks, not their group's, not the
 * panel's remarks. Every JSON response to a student drops studentEvaluations and the
 * mid/end/final evaluation records; faculty and admin responses keep them.
 */
import request from 'supertest';
import app from '../../app';
import Group from '../../models/Group';
import Project from '../../models/Project';
import { createTestUser, generateToken, createTestGroup, createTestProject } from '../helpers/factories';
import { UserRole } from '../../models/User';
import { stripResults } from '../../utils/hideResults';

jest.mock('../../utils/emailService', () => ({
    sendEmail: jest.fn().mockResolvedValue({ ok: true }),
    getEmailOutage: jest.fn().mockReturnValue(null),
    emailOutageMessage: jest.fn().mockReturnValue('Email service unavailable'),
}));

const RESULT_FIELDS = ['studentEvaluations', 'midTermEvaluation', 'endTermEvaluation', 'finalReportEvaluation'];

const gradedProject = async () => {
    const mentor = await createTestUser({ role: UserRole.FACULTY, email: `mentor-${Date.now()}@iiitnr.ac.in` });
    const { group, members: [student] } = await createTestGroup(1);
    const project = await createTestProject(group._id, { status: 'Approved', faculty: mentor._id as any });
    await Project.updateOne({ _id: project._id }, {
        studentEvaluations: [{ student: student._id, evalType: 'mid-term', marks: 27 }],
        midTermEvaluation: { remarks: 'good work', gradedBy: mentor._id, date: new Date() },
        endTermEvaluation: { remarks: 'solid', gradedBy: mentor._id, date: new Date() },
    });
    await Group.updateOne({ _id: group._id }, { project: project._id, status: 'Approved' });
    return { mentor, student, project };
};

const get = (url: string, user: any) => request(app).get(url).set('x-auth-token', generateToken(user));

const expectNoResults = (obj: any) => {
    for (const f of RESULT_FIELDS) expect(obj).not.toHaveProperty(f);
};

describe('evaluation results are hidden from students', () => {
    it('GET /api/groups/my leaves results off the group project and every proposal', async () => {
        const { student } = await gradedProject();
        const res = await get('/api/groups/my', student);
        expect(res.status).toBe(200);
        expect(res.body.project.title).toBe('Test Project');
        expectNoResults(res.body.project);
        expect(res.body.projects).toHaveLength(1);
        res.body.projects.forEach(expectNoResults);
        expect(JSON.stringify(res.body)).not.toContain('good work');
    });

    it('GET /api/projects leaves results off the student\'s projects', async () => {
        const { student } = await gradedProject();
        const res = await get('/api/projects', student);
        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);
        expectNoResults(res.body[0]);
    });

    it('the mentor still gets the results', async () => {
        const { mentor } = await gradedProject();
        const res = await get('/api/groups/mentees', mentor);
        expect(res.status).toBe(200);
        expect(res.body[0].project.studentEvaluations[0].marks).toBe(27);
        expect(res.body[0].project.midTermEvaluation.remarks).toBe('good work');
    });
});

describe('stripResults', () => {
    it('removes result fields at any depth and keeps everything else', () => {
        const d = new Date('2026-01-01T00:00:00Z');
        expect(stripResults({
            a: 1, date: d, studentEvaluations: [{ marks: 1 }],
            nested: [{ midTermEvaluation: {}, keep: 'x', deeper: { finalReportEvaluation: 1, ok: true } }],
        })).toEqual({ a: 1, date: d.toISOString(), nested: [{ keep: 'x', deeper: { ok: true } }] });
    });

    it('passes primitives and null through', () => {
        expect(stripResults(null)).toBeNull();
        expect(stripResults('ok')).toBe('ok');
        expect(stripResults(undefined)).toBeUndefined();
    });
});
