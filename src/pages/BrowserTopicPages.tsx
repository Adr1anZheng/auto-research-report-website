import { lazy, type ComponentType } from "react";
import { createTopicRoute } from "./TopicRoute";

// Keep reader styles out of the landing page. Share the preload (including
// CSS errors) with React.lazy, but let a failed speculative load retry.
function reader<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  let pending: Promise<{ default: T }> | undefined;
  function preload() {
    return pending ??= Promise.all([load(), import("./topics.css")])
      .then(([module]) => module)
      .catch(error => { pending = undefined; throw error; });
  }
  return Object.assign(lazy(preload), { preload });
}

const topics = {
  "distributed-parallel-optimization": reader(() => import("./DistributedParallelTopic")),
  "inference-diagnosis": reader(() => import("./InferenceDiagnosisTopic")),
  "distributed-inference-control-plane": reader(() => import("./ControlPlaneTopic")),
  "aclgraph": reader(() => import("./AclGraphTopic")),
  "speculative-decoding": reader(() => import("./SpecDecTopic")),
  "slo-inference-execution": reader(() => import("./SloExecutionTopic")),
  "kv-quantization": reader(() => import("./KvQuantizationTopic")),
  "kv-eviction": reader(() => import("./KvEvictionTopic")),
  "pd-disaggregation": reader(() => import("./PdDisaggregationTopic")),
  "rsi": reader(() => import("./RsiTopic")),
  "sparse-kv": reader(() => import("./SparseKvTopic")),
  "kv-reuse": reader(() => import("./KvReuseTopic")),
  "operator-optimization": reader(() => import("./OperatorOptimizationTopic")),
};
const views = {
  topics,
  TopicDirectory: reader(() => import("./TopicDirectory")),
  PipelineReorderingTopic: reader(() => import("./PipelineReorderingTopic")),
  PinnedAnalysis: reader(() => import("./AnalysisSelection").then(m => ({ default: m.PinnedAnalysis }))),
  ArchivedRelatedGroupMods: reader(() => import("../features/group-mods/RelatedGroupMods").then(m => ({ default: m.ArchivedRelatedGroupMods }))),
  PublicTopicVersion: reader(() => import("./PublicTopicVersion")),
  TopicAcademicPaper: reader(() => import("./TopicAcademicPaper")),
  TopicResearchReport: reader(() => import("./TopicResearchReport")),
  EngineeringTopicWorkbench: reader(() => import("./EngineeringTopicWorkbench")),
};

export function preloadTopicReader(pathname: string, search = "") {
  const id = /^\/topics\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (!id) return;
  const query = new URLSearchParams(search);
  const view = query.get("view");
  const target = id === "pipeline-reordering" ? views.PipelineReorderingTopic
    : view === "analysis-source" ? views.PinnedAnalysis
    : view === "report" && query.has("version") ? views.PublicTopicVersion
    : Object.hasOwn(topics, id) ? topics[id as keyof typeof topics] : undefined;
  void target?.preload().catch(() => { /* The route boundary handles navigation failures. */ });
}

export default createTopicRoute(views);
