import { Response } from 'express';

// Evaluation results are never shown to students: not their own marks, not their group's,
// not the panel's remarks. Rather than trusting every endpoint that returns a project
// (the group view, the project list, the documents returned after an edit or an upload…)
// to leave these out, every JSON response to a student is scrubbed of them on the way out.
export const RESULT_KEYS = ['studentEvaluations', 'midTermEvaluation', 'endTermEvaluation', 'finalReportEvaluation'];

const strip = (value: any): any => {
    if (Array.isArray(value)) return value.map(strip);
    if (value && typeof value === 'object') {
        const out: any = {};
        for (const [k, v] of Object.entries(value)) {
            if (!RESULT_KEYS.includes(k)) out[k] = strip(v);
        }
        return out;
    }
    return value;
};

/** Removes evaluation results from a response body, at any depth. */
export const stripResults = (body: any): any => {
    if (body === undefined || body === null || typeof body !== 'object') return body;
    // Round-trip through JSON first so Mongoose documents, ObjectIds and Dates become the
    // plain values res.json would have sent anyway.
    return strip(JSON.parse(JSON.stringify(body)));
};

/** Makes every later res.json on this response drop evaluation results. */
export const hideResultsFrom = (res: Response) => {
    const json = res.json.bind(res);
    res.json = (body?: any) => json(stripResults(body));
};
