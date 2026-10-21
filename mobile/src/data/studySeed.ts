import type { Option } from "../lib/planner";
export type Material = {
  id: string;
  course_code: string;
  title: string;
  category: "pyq" | "notes";
  author: string;
  price_paise: number;
  description: string;
  body?: string;
  file_key?: string;
  mime_type?: string;
  file_name?: string;
  own?: boolean;
  url?: string;
  exam?: string;
};
export const notes: Material[] = [
  {
    id: "note-sql",
    course_code: "CSE3001",
    title: "SQL, without the last-minute panic",
    category: "notes",
    author: "VITBuddy · original demo notes",
    price_paise: 0,
    description: "A compact revision sheet on joins, grouping and subqueries.",
    body: "01 / Start with the rows\nWHERE filters individual rows before grouping. HAVING filters groups after aggregation. To count orders per customer, group by the customer identifier; use HAVING COUNT(*) > 3 to retain customers with more than three orders.\n\n02 / Keep the unmatched rows\nA LEFT JOIN preserves every row from the left table. When there is no match, columns on the right are NULL. COUNT(*) counts that preserved row; COUNT(right_table.id) counts only non-NULL IDs.\n\n03 / Think in sets\nA subquery can return a scalar, a column, or a table. Compare salary to (SELECT AVG(salary) FROM employees) to find above-average salaries. A correlated subquery references a column in the outer query and must be reasoned about in that context.\n\n04 / Check yourself\nWhy does filtering the right table in WHERE sometimes remove unmatched rows after a LEFT JOIN? Because NULL does not satisfy ordinary equality predicates. Put the condition in ON when unmatched left rows must remain.\n\nOriginal learning material, not an official answer key.",
  },
  {
    id: "note-dsa",
    course_code: "CSE2001",
    title: "The complexity pocket guide",
    category: "notes",
    author: "VITBuddy · original demo notes",
    price_paise: 4900,
    description:
      "Preview: reason about loops, binary search and graph traversal. An original demo document.",
    body: "01 / Count the growing work\nA loop visiting n items performs O(n) work when each iteration has bounded cost. Two independent sequential loops are still O(n). Nested loops each visiting all n items usually give O(n²), but inspect their bounds before deciding.\n\n02 / Halve the search space\nBinary search on sorted random-access data eliminates roughly half the candidates each step. The worst-case number of comparisons grows as O(log n). Sorting first costs extra and may not be worthwhile for a single search.\n\n03 / Follow the graph\nWith adjacency lists, breadth-first and depth-first traversal visit each reachable vertex and inspect each reachable edge: O(V + E). Mark visited vertices to avoid revisiting cycles. BFS finds shortest paths in unweighted graphs; it does not generally solve weighted shortest paths.\n\n04 / Space counts too\nAn iterative binary search uses O(1) auxiliary space. Recursive DFS can use O(V) stack space on a long path. An algorithm that runs quickly may still exceed memory limits.\n\nOriginal demo notes. The checkout in this app does not take payment.",
  },
  {
    id: "note-os",
    course_code: "CSE2005",
    title: "Deadlocks: four conditions, one checklist",
    category: "notes",
    author: "VITBuddy · original demo notes",
    price_paise: 0,
    description:
      "Understand mutual exclusion, hold-and-wait, no preemption and circular wait.",
    body: "A deadlock can occur when all four necessary conditions hold together.\n\nMutual exclusion: a resource cannot be used by more than one process at a time.\nHold and wait: a process keeps resources while waiting for others.\nNo preemption: resources cannot simply be taken away.\nCircular wait: each process in a cycle waits for a resource held by the next.\n\nPrevention breaks at least one condition. For example, imposing a consistent ordering on resource acquisition prevents circular wait. Avoidance, such as the Banker’s algorithm, evaluates whether granting a request leaves the system in a safe state.\n\nA safe state has some completion order for all processes. An unsafe state is not necessarily already deadlocked.\n\nOriginal revision notes; verify course-specific expectations with your faculty.",
  },
];
export const seedOptions: Option[] = [
  [
    "db-a",
    "CSE3001",
    "Database Management Systems",
    "Demo faculty A",
    "A11 A12 A13",
    "AB-201",
  ],
  [
    "db-b",
    "CSE3001",
    "Database Management Systems",
    "Demo faculty B",
    "B11 B12 B13",
    "AB-202",
  ],
  [
    "ds-a",
    "CSE2001",
    "Data Structures & Algorithms",
    "Demo faculty C",
    "A11 A12 A13",
    "AB-301",
  ],
  [
    "ds-b",
    "CSE2001",
    "Data Structures & Algorithms",
    "Demo faculty D",
    "C11 C12 C13",
    "AB-302",
  ],
  [
    "os-a",
    "CSE2005",
    "Operating Systems",
    "Demo faculty E",
    "D11 D12 D13",
    "AB-401",
  ],
  [
    "ma-a",
    "MAT2002",
    "Discrete Mathematics",
    "Demo faculty F",
    "E11 E12 E13",
    "AB-402",
  ],
].map(([id, course_code, course_title, faculty_name, slots, venue]) => ({
  id,
  course_code,
  course_title,
  faculty_name,
  slot_codes: slots.split(" "),
  credits: 3,
  venue,
}));
