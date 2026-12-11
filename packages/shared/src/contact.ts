import { z } from 'zod';

export const CONTACT_TOPICS = {
  technical: 'תקלה או שימוש במערכת',
  accessibility: 'נגישות ובקשת התאמה',
  privacy: 'פרטיות ועיון במידע',
  report: 'דיווח על עמוד או שימוש לרעה',
  other: 'נושא אחר',
} as const;

export const ContactTopic = z.enum(Object.keys(CONTACT_TOPICS) as (keyof typeof CONTACT_TOPICS)[]);

export const ContactInput = z.object({
  topic: ContactTopic,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  message: z.string().trim().min(10).max(2000),
});

export interface ContactRequest extends z.infer<typeof ContactInput> {
  id: string;
  createdAt: number;
  resolvedAt: number | null;
}
