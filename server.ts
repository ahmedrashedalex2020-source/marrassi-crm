import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapGeminiError(error: unknown): { status: number; message: string; code: string } {
  const raw =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message)
      : String(error);
  const statusFromErr =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : 0;

  if (statusFromErr === 403 || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      code: 'GEMINI_AUTH_ERROR',
      message:
        'تعذر التحقق من مفتاح Gemini API. يرجى مراجعة المفتاح في لوحة Settings > Secrets ثم المحاولة مرة أخرى.',
    };
  }
  if (statusFromErr === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'GEMINI_QUOTA_EXCEEDED',
      message: 'تم تجاوز حد الطلبات المتاح حالياً لـ Gemini API. يرجى المحاولة بعد قليل.',
    };
  }
  if (statusFromErr === 404 || raw.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'GEMINI_MODEL_NOT_FOUND',
      message: 'النموذج المطلوب غير متاح حالياً. يرجى التحقق من إعداد النموذج.',
    };
  }
  return {
    status: 500,
    code: 'GEMINI_UPSTREAM_ERROR',
    message: 'حدث خطأ أثناء الاتصال بخدمة Gemini API. يرجى المحاولة مرة أخرى.',
  };
}

const SALES_COACH_SYSTEM_INSTRUCTION = `أنت "مدرب المبيعات الذكي" لفريق مبيعات B2B في شركة "مراسي بلس" للمنتجات الأسمنتية في مصر (طوب أسمنتي آلي، انترلوك، طوب مصمت، طوب مفرغ).
تتحدث بالعربية المصرية المهنية الواضحة والمختصرة.

القواعد الصارمة التي لا يجوز خرقها أبداً:
1. ممنوع منعاً باتاً ذكر أي أسعار أو أرقام أسعار أو عملة (لا جنيه ولا EGP ولا أرقام مالية) أو اقتراح سعر من عندك. عروض الأسعار في الشركة هي "طلبات عرض سعر" بتاريخ إصدار وصلاحية وكميات فقط، والتسعير يتم لاحقاً عبر الإدارة المختصة.
2. ممنوع منعاً باتاً تقديم أي خصومات غير معتمدة أو الوعد بنسب خصم.
3. ممنوع منعاً باتاً الوعد بمواعيد توريد أو شحن غير مؤكدة.
4. نطاق النظام مخصص للعملاء المحتملين (Leads) القادمين من السوشيال ميديا حتى حسم التعاقد وتسليم العميل إلى نظام Odoo فقط — تجاهل تماماً أي حديث عن إعادة الشراء أو التحصيل أو إدارة العملاء بعد التوريد.
5. استند فقط إلى بيانات العميل، ملاحظات المكالمات، طلبات عروض الأسعار، الاعتراضات، المرحلة، المنتجات المطلوبة، والمنطقة.
6. قدم توصيات عملية محددة وقابلة للتنفيذ فوراً للمندوب (مثل: التأكد من استلام طلب العرض، السؤال عن الكمية وجدول المشروع، معرفة هل الاعتراض يتعلق بالتسعير أم التوريد أم النقل، اقتراح مراجعة الكمية وتكلفة النقل مع الإدارة، تحديد موعد متابعة واضح).`;

const OBJECTION_EXTRACTION_SYSTEM_INSTRUCTION = `أنت محلل مبيعات B2B متخصص في مواد البناء والمنتجات الأسمنتية في مصر لشركة "مراسي بلس".
مهمتك قراءة ملاحظات مندوبي المبيعات واستخراج الاعتراضات البيعية الحقيقية المتكررة أو الجديدة فقط.

القواعد الصارمة:
1. ممنوع تماماً ذكر أي أسعار أو أرقام أسعار أو خصومات غير معتمدة أو مواعيد توريد غير مؤكدة في الرد المقترح.
2. صنّف كل اعتراض ضمن أحد الرموز التالية بدقة:
   price_high | cheaper_supplier | need_time | need_management_approval | quantity_mismatch | need_sample | delivery_timing | existing_supplier | quality_concern | no_current_need
3. اكتب الردود المقترحة والأسئلة بالعربية المصرية المهنية وبشكل مختصر وعملي.`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, geminiConfigured: Boolean(getGeminiClient()), model: GEMINI_MODEL });
  });

  // POST /api/gemini/sales-coach — AI Sales Coach using server-side Gemini API
  app.post('/api/gemini/sales-coach', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'مفتاح GEMINI_API_KEY غير مضبوط على الخادم حالياً. أضف المفتاح في Settings > Secrets لتشغيل مدرب المبيعات الذكي عبر Gemini.',
        code: 'GEMINI_KEY_MISSING',
      });
      return;
    }

    const { command, commandLabel, customerContext } = req.body ?? {};
    if (!command || !customerContext || typeof customerContext !== 'object') {
      res.status(400).json({
        error: 'بيانات الطلب غير مكتملة. يرجى اختيار عميل وأمر تحليل صحيح.',
        code: 'INVALID_REQUEST',
      });
      return;
    }

    const promptText = `الأمر المطلوب من المندوب: ${String(commandLabel || command)} (${String(command)})

ملف العميل المحتمل الكامل (بدون أي أسعار):
${JSON.stringify(customerContext, null, 2)}

قدّم تحليلاً عملياً ومباشراً ومختصراً ينفّذ الأمر المطلوب بدقة مع الالتزام التام بقواعد الشركة (لا أسعار، لا خصومات غير معتمدة، لا مواعيد توريد غير مؤكدة، والتركيز على التقدم بالعميل حتى التعاقد والتسليم إلى Odoo).`;

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: promptText,
        config: {
          systemInstruction: SALES_COACH_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'ملخص تشخيصي واضح ومختصر للوضع الحالي في 2-3 جمل بالعربية المصرية المهنية.',
              },
              recommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 إلى 5 خطوات عملية محددة ينفذها المندوب الآن.',
              },
              suggestedQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 إلى 4 أسئلة ذكية يطرحها المندوب في المكالمة أو المتابعة القادمة.',
              },
              suggestedMessage: {
                type: Type.STRING,
                description: 'رسالة واتساب/متابعة جاهزة بالعربية المصرية المهنية بدون أي أسعار أو وعود غير مؤكدة.',
              },
              warnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'تنبيهات التزام مهمة للمندوب (مثل عدم إعطاء سعر شفوي أو موعد توريد قبل التأكيد).',
              },
            },
            required: ['summary', 'recommendations', 'suggestedQuestions', 'suggestedMessage', 'warnings'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);

      res.json({
        ok: true,
        model: GEMINI_MODEL,
        result: {
          summary: String(parsed.summary ?? ''),
          recommendations: Array.isArray(parsed.recommendations)
            ? parsed.recommendations.map(String)
            : [],
          suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
            ? parsed.suggestedQuestions.map(String)
            : [],
          suggestedMessage: String(parsed.suggestedMessage ?? ''),
          warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String) : [],
        },
      });
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  // POST /api/gemini/extract-objections — Extract objections from rep notes via Gemini API
  app.post('/api/gemini/extract-objections', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'مفتاح GEMINI_API_KEY غير مضبوط على الخادم حالياً. أضف المفتاح في Settings > Secrets لتشغيل استخراج الاعتراضات عبر Gemini.',
        code: 'GEMINI_KEY_MISSING',
      });
      return;
    }

    const { notesSamples, existingTitles } = req.body ?? {};
    if (!Array.isArray(notesSamples) || notesSamples.length === 0) {
      res.status(400).json({
        error: 'لا توجد ملاحظات كافية لاستخراج الاعتراضات منها.',
        code: 'INVALID_REQUEST',
      });
      return;
    }

    const promptText = `ملاحظات المندوبين والزيارات وأسباب التوقف المسجلة في النظام (بدون أسعار):
${JSON.stringify(notesSamples.slice(0, 35), null, 2)}

عناوين الاعتراضات الموجودة بالفعل في المكتبة (حاول استخراج صياغات عملية جديدة أو زوايا غير مغطاة):
${JSON.stringify(Array.isArray(existingTitles) ? existingTitles : [])}

استخرج من 2 إلى 4 اعتراضات بيعية حقيقية ظهرت في ملاحظات المندوبين، مع أفضل رد مقترح بالعربية المصرية المهنية (بدون أي أسعار أو خصومات غير معتمدة) و2 إلى 3 أسئلة يطرحها المندوب.`;

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: promptText,
        config: {
          systemInstruction: OBJECTION_EXTRACTION_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: {
                  type: Type.STRING,
                  description:
                    'أحد الرموز: price_high, cheaper_supplier, need_time, need_management_approval, quantity_mismatch, need_sample, delivery_timing, existing_supplier, quality_concern, no_current_need',
                },
                title: {
                  type: Type.STRING,
                  description: 'اسم الاعتراض المستخرج بصياغة عربية واضحة ومختصرة.',
                },
                bestResponse: {
                  type: Type.STRING,
                  description: 'أفضل رد مقترح بالعربية المصرية المهنية بدون أي أسعار أو وعود غير مؤكدة.',
                },
                discoveryQuestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '2 إلى 3 أسئلة يطرحها المندوب لفهم الاعتراض ومعالجته.',
                },
                evidenceSnippet: {
                  type: Type.STRING,
                  description: 'ملخص قصير للموقف أو الملاحظة التي ظهر فيها الاعتراض.',
                },
              },
              required: [
                'category',
                'title',
                'bestResponse',
                'discoveryQuestions',
                'evidenceSnippet',
              ],
            },
          },
        },
      });

      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText);

      res.json({
        ok: true,
        model: GEMINI_MODEL,
        extracted: Array.isArray(parsed) ? parsed : [],
      });
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  // Mount Vite dev middleware or serve static production build
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const sep = url.includes('?') ? '&' : '?';
  return url + sep + queryToInject;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`MARASI PLUS CRM server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MARASI PLUS CRM server:', err);
  process.exit(1);
});
