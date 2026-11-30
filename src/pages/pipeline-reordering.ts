import data from "./pipeline-reordering-data.json";
import { findAclGraphCardById, getAclGraphAnalysisStats, type AclGraphProblem } from "./aclgraph-analysis";

export const PIPELINE_PATH = "/topics/pipeline-reordering";
export const PIPELINE_TITLE = "流水线重排";
export const PIPELINE_DESCRIPTION = "在依赖正确的前提下，重新安排主机、计算与通信的执行时机，减少推理中的等待和空泡。";
export type PipelineProblem = AclGraphProblem & {
  relations: { cardIds: string[]; summary: string }[];
};
export const PIPELINE_PROBLEMS = data.problems as PipelineProblem[];
export const PIPELINE_SCOPE = data.scope;
export const PIPELINE_PROVENANCE = data.provenance;
export const PIPELINE_UPDATED_AT = data.updatedAt;
export const PIPELINE_CATEGORIES = [
  {
    "id": "host-device",
    "title": "主机与设备流水",
    "summary": "让输入准备与设备执行交叠，减少设备等待主机。",
    "question": "设备为什么要停下来等下一步输入？",
    "introduction": "主机先处理输出、调度并准备输入，再交给设备计算。设备执行第 N 步时，主机可以准备已经满足依赖的第 N+1 步工作，让下一步输入及时就绪。",
    "methods": [
      "根据主机往返与设备步长安排在途批次。",
      "提前准备下一步，同时保留本步仍在上传的输入。"
    ],
    "boundary": "未生成的采样结果不能提前消费；源缓冲要保留到异步拷贝完成。",
    "coverage": "当前材料覆盖可配置异步调度深度，以及异步索引上传的源缓冲寿命。",
    "problemIds": [
      "host-device",
      "host-buffer"
    ]
  },
  {
    "id": "compute-communication",
    "title": "计算与通信流水",
    "summary": "通过拆批、分块，用独立计算覆盖通信等待。",
    "question": "一个微批通信时，另一个微批能否先计算？",
    "introduction": "同一微批必须先计算再通信；不同微批之间没有数据依赖时，可以把后一微批的计算安排在前一微批的通信期间。拆批创造重叠机会，也会改变矩阵大小和执行开销。",
    "methods": [
      "把输入拆成可独立推进的微批或数据块。",
      "比较串行、只拆批和拆批并重叠的完成时间。"
    ],
    "boundary": "收益要覆盖拆批、额外访存、同步及图模式切换的成本。",
    "coverage": "当前以 NanoFlow 和 vLLM 双批次重叠为例，保留各自的负载与图模式条件。",
    "problemIds": [
      "microbatch"
    ]
  },
  {
    "id": "operator",
    "title": "设备内算子流水",
    "summary": "调整算子发射顺序和资源分配，减少并发争用。",
    "question": "依赖允许并行，为什么同时执行反而更慢？",
    "introduction": "设备内的算子只有在输入就绪时才能开始。独立算子可交错发射或放在不同流中，但它们仍可能争用执行单元、寄存器和带宽；需要同时安排顺序与资源份额。",
    "methods": [
      "先从数据依赖中找出可并行的算子。",
      "比较执行顺序与资源预算，测量并发干扰。"
    ],
    "boundary": "可同时开始不等于会更快；GPU 与昇腾的资源约束需分别分析。",
    "coverage": "当前材料覆盖 Opara 的发射顺序，以及昇腾工程中重叠争用与资源限额的案例。",
    "problemIds": [
      "resource-order"
    ]
  },
  {
    "id": "cross-device",
    "title": "跨设备与跨阶段流水",
    "summary": "协调多卡和相邻阶段的推进，减少空泡与失配。",
    "question": "不同设备怎样接续工作，又不打乱数据对应关系？",
    "introduction": "模型分布在多个设备或阶段时，一段计算的输出会成为下一段的输入。不同微批可以在相邻阶段同时推进；阶段耗时不均会留下空泡，通信参与、消息匹配与有效数据范围也必须一致。",
    "methods": [
      "安排微批在相邻阶段间的推进，核对各阶段负载。",
      "先保持通信顺序、消息匹配和有效行约定，再调整本地执行。"
    ],
    "boundary": "流水阶段传输与同组集合通信的约束不同，不能直接互相外推。",
    "coverage": "当前涵盖微批空泡、固定与动态分块、Decode 再平衡，以及多卡推进和阶段数据约定；各项结论保留硬件、引擎和延迟约束。",
    "problemIds": [
      "distributed",
      "stage-bubbles"
    ]
  }
];
export type PipelineCategory = typeof PIPELINE_CATEGORIES[number];
export function getPipelineCategoryForProblem(problemId: string) {
  return PIPELINE_CATEGORIES.find(category => category.problemIds.includes(problemId));
}
export function getPipelineCategoryProblems(category: PipelineCategory) {
  return PIPELINE_PROBLEMS.filter(problem => category.problemIds.includes(problem.id));
}
export function pipelineCategoryHref(categoryId: string, section: "guide" | "analysis") {
  const params = new URLSearchParams();
  if (section === "analysis") params.set("view", "analysis");
  params.set("category", categoryId);
  return PIPELINE_PATH + "?" + params.toString();
}
export function pipelineCardHref(problemId: string, cardId: string) {
  const params = new URLSearchParams({ view: "analysis", problem: problemId, card: cardId });
  const category = getPipelineCategoryForProblem(problemId);
  if (category) params.set("category", category.id);
  return PIPELINE_PATH + "?" + params.toString();
}
export const pipelineStats = getAclGraphAnalysisStats(PIPELINE_PROBLEMS);
export const pipelineSections = [
  { id: "guide", label: "导引", search: "" },
  { id: "analysis", label: "专题剖析", search: "view=analysis" },
] as const;

export function resolvePipelineSearch(query: URLSearchParams) {
  const rawCard = query.get("card");
  const entry = rawCard ? findAclGraphCardById(rawCard, PIPELINE_PROBLEMS) : undefined;
  const rawProblem = query.get("problem");
  const problemId = entry?.problem.id ?? PIPELINE_PROBLEMS.find(p => p.id === rawProblem)?.id;
  const section: "guide" | "analysis" = query.get("view") === "analysis" || entry || problemId ? "analysis" : "guide";
  const requestedCategory = PIPELINE_CATEGORIES.find(category => category.id === query.get("category"));
  const category = (problemId ? getPipelineCategoryForProblem(problemId) : undefined) ?? requestedCategory ?? PIPELINE_CATEGORIES[0];
  const params = new URLSearchParams();
  for (const [key, value] of query) if (/^utm_/i.test(key)) params.append(key, value);
  if (section === "analysis") {
    params.set("view", "analysis");
    if (problemId) params.set("problem", problemId);
    if (entry) params.set("card", entry.card.id);
  }
  if (requestedCategory || problemId) params.set("category", category.id);
  return { section, category, params, needsNormalize: params.toString() !== query.toString(), hasTarget: Boolean(entry || problemId) };
}

export type PipelineScenario = "balanced" | "communication" | "contention";
export const pipelineScenarios = {
  balanced: { label: "资源互补", compute: 4, communication: 3, penalty: 0 },
  communication: { label: "通信占优", compute: 3, communication: 6, penalty: 0 },
  contention: { label: "资源争用", compute: 4, communication: 3, penalty: 5 },
} as const;
export type PipelineTask = { id: "compute-a" | "comm-a" | "compute-b" | "comm-b"; lane: "compute" | "communication"; batch: "A" | "B"; start: number; end: number };

/** Two independent microbatches, one compute engine and one communication engine.
 * Each batch's communication waits for its own compute. B can compute during A's communication.
 * penalty illustrates B's slowdown during overlap; it is not a measured backend model.
 */
export function buildPipelineSchedule(compute: number, communication: number, overlap: boolean, penalty = 0) {
  if (![compute, communication].every(n => Number.isFinite(n) && n > 0) || !Number.isFinite(penalty) || penalty < 0) {
    throw new RangeError("Pipeline durations must be positive and the overlap penalty nonnegative.");
  }
  const bStart = overlap ? compute : compute + communication;
  const bEnd = bStart + compute + (overlap ? penalty : 0);
  const commBStart = Math.max(compute + communication, bEnd);
  const tasks: PipelineTask[] = [
    { id: "compute-a", lane: "compute", batch: "A", start: 0, end: compute },
    { id: "comm-a", lane: "communication", batch: "A", start: compute, end: compute + communication },
    { id: "compute-b", lane: "compute", batch: "B", start: bStart, end: bEnd },
    { id: "comm-b", lane: "communication", batch: "B", start: commBStart, end: commBStart + communication },
  ];
  return { tasks, total: commBStart + communication };
}


export type StageTask = { stage: number; batch: number; start: number; end: number };
/** One forward pass of independent microbatches, fixed stage times, no transfer or autoregressive feedback cost. */
export function buildStageSchedule(durations: readonly number[], batches: number) {
  if (!durations.length || durations.length > 8 || durations.some(n => !Number.isFinite(n) || n <= 0)
    || !Number.isSafeInteger(batches) || batches < 1 || batches > 32) throw new RangeError("Invalid pipeline stage configuration.");
  const ends = durations.map(() => 0);
  const tasks: StageTask[] = [];
  for (let batch = 0; batch < batches; batch++) {
    let ready = 0;
    durations.forEach((duration, stage) => {
      const start = Math.max(ready, ends[stage]);
      const end = start + duration;
      tasks.push({ stage, batch, start, end });
      ends[stage] = end;
      ready = end;
    });
  }
  const total = Math.max(...ends);
  const work = batches * durations.reduce((sum, n) => sum + n, 0);
  return { tasks, total, serialTotal: work, idle: durations.length * total - work, utilization: work / (durations.length * total) };
}
