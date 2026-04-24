"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerFooter,
  DrawerClose,
} from "@/components/ui/drawer";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import PdfViewer from "@/components/talent/PdfViewer";
import { Heart, ThumbsDown, MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

// Types
interface ResumeItem {
  path: string;
  fileName: string;
  size: number;
  lastModified: string | Date;
  url?: string;
  meta?: any;
}

interface SearchResultItem {
  // DB row shape is env-configured; include common fields used
  file_path?: string;
  name?: string;
  school?: string;
  degree_tier?: string;
  major?: string;
  years_experience?: number;
  [k: string]: any;
}

export default function TalentMasterPage() {
  // Repo list state
  const [loadingRepo, setLoadingRepo] = useState(false);
  const [repoItems, setRepoItems] = useState<ResumeItem[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string | undefined>(undefined);
  const [selectedSet, setSelectedSet] = useState<Record<string, boolean>>({});
  // Collections
  const [collections, setCollections] = useState<string[]>([]);
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);

  // Search state
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [searchItems, setSearchItems] = useState<SearchResultItem[]>([]);
  const [searchSelectedSet, setSearchSelectedSet] = useState<
    Record<string, boolean>
  >({});
  const [searchPage, setSearchPage] = useState(1);
  const [searchPageSize, setSearchPageSize] = useState(20);
  const [searchTotal, setSearchTotal] = useState(0);

  // Search form
  const [keyword, setKeyword] = useState("");
  // Facets
  const [facetSchools, setFacetSchools] = useState<string[]>([]);
  const [facetMajors, setFacetMajors] = useState<string[]>([]);
  const [facetDegreeTiers, setFacetDegreeTiers] = useState<string[]>([]);
  // Selected filters
  const [selectedSchools, setSelectedSchools] = useState<string[]>([]);
  const [selectedMajors, setSelectedMajors] = useState<string[]>([]);
  const [selectedDegreeTiers, setSelectedDegreeTiers] = useState<string[]>([]);
  const [flag985, setFlag985] = useState(false);
  const [flag211, setFlag211] = useState(false);

  // UI toggles
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);
  // Drawer open state
  const [showFilters, setShowFilters] = useState(false);
  const [likedItems, setLikedItems] = useState<Record<string, SearchResultItem>>({});
  const [dislikedItems, setDislikedItems] = useState<Record<string, SearchResultItem>>({});
  const [showDislikedDrawer, setShowDislikedDrawer] = useState(false);

  // 新增：专业（单选）
  const SPECIALTY_OPTION =
    "人工智能、自动化、计算机类、计算机科学与技术类、软件工程类、电子信息类、信息与通信工程类、控制科学与工程类、机械工程类、航空航天类、数学类";
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>(SPECIALTY_OPTION); // 默认选第一个

  // Curated options from user
  const CURATED_SCHOOLS = useMemo(() => [
    '北京大学',
    '中国人民大学',
    '清华大学',
    '中国科学院大学',
    '北京交通大学',
    '北京工业大学',
    '北京航空航天大学',
    '北京理工大学',
    '北京科技大学',
    '北京邮电大学',
    '北京师范大学',
    '南开大学',
    '天津大学',
    '大连理工大学',
    '东北大学',
    '吉林大学',
    '哈尔滨工业大学',
    '哈尔滨工程大学',
    '复旦大学',
    '同济大学',
    '上海交通大学',
    '南京大学',
    '东南大学',
    '南京航空航天大学',
    '南京理工大学',
    '浙江大学',
    '中国科学技术大学',
    '合肥工业大学',
    '厦门大学',
    '山东大学',
    '武汉大学',
    '华中科技大学',
    '国防科学技术大学',
    '湖南大学',
    '中山大学',
    '华南理工大学',
    '重庆大学',
    '西南交通大学',
    '电子科技大学',
    '西安交通大学',
    '西北工业大学',
    '西安电子科技大学',
    '兰州大学',
    '四川大学',
    '中南大学',
  ], []);

  const CURATED_MAJORS = useMemo(() => [
    '智能软件评测技术研究',
    '数据智能算法技术研究/应用',
    '软件评测',
    'FPGA测评',
    '软件研发',
    '信息系统运维',
    '信息安全评估',
    '信息化装备总体设计',
  ], []);

  const schoolsOptions = CURATED_SCHOOLS.length ? CURATED_SCHOOLS : facetSchools;
  const majorsOptions = CURATED_MAJORS.length ? CURATED_MAJORS : facetMajors;
  // 学历层级隐藏“大专”和“本科”
  const degreeTierOptions = useMemo(
    () => (facetDegreeTiers || []).filter((d) => d !== '大专' && d !== '本科'),
    [facetDegreeTiers]
  );
  const getItemId = (item: SearchResultItem | ResumeItem | any) =>
    item?.file_path || item?.result_filename || item?.source || item?._id || item?.path || '';

  const likedList = useMemo(() => Object.values(likedItems), [likedItems]);
  const dislikedList = useMemo(() => Object.values(dislikedItems), [dislikedItems]);

  // 结果过滤：只看喜欢 / 过滤不喜欢（默认开启过滤不喜欢）
  // 实际过滤逻辑已经交给后端（onlyLiked / excludeDisliked），前端只负责展示
  const [onlyShowLiked, setOnlyShowLiked] = useState(false);
  const [hideDisliked, setHideDisliked] = useState(true);

  const filteredSearchItems = useMemo(() => searchItems, [searchItems]);

  const toggleLike = async (item: SearchResultItem) => {
    const id = getItemId(item);
    if (!id) return;
    // 本地状态：互斥切换
    setLikedItems((prev) => {
      if (prev[id]) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: item };
    });
    setDislikedItems((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });

    // 后端持久化
    try {
      const isLiked = !!likedItems[id];
      const newStatus = isLiked ? "none" : "liked";
      await fetch("/api/talent/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collection: selectedCollection || undefined,
          file_path: id,
          status: newStatus,
          item: {
            name: item.name,
            school: item.school,
            degree_tier: item.degree_tier,
            major: item.major,
          },
        }),
      });

      // 点赞/取消点赞后，保持当前页不变，但重新请求当前页数据（由后端补满）
      const currentPage = searchPage;
      await submitSearch(currentPage, undefined, false, onlyShowLiked, hideDisliked);
    } catch (e) {
      console.error("update like failed", e);
    }
  };

  const toggleDislike = async (item: SearchResultItem) => {
    const id = getItemId(item);
    if (!id) return;
    // 本地状态：互斥切换
    setDislikedItems((prev) => {
      if (prev[id]) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: item };
    });
    setLikedItems((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });

    // 后端持久化
    try {
      const isDisliked = !!dislikedItems[id];
      const newStatus = isDisliked ? "none" : "disliked";
      await fetch("/api/talent/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collection: selectedCollection || undefined,
          file_path: id,
          status: newStatus,
          item: {
            name: item.name,
            school: item.school,
            degree_tier: item.degree_tier,
            major: item.major,
          },
        }),
      });

      // 标记不喜欢/取消不喜欢后，保持当前页不变，重新请求当前页数据（由后端补满）
      const currentPage = searchPage;
      await submitSearch(currentPage, undefined, false, onlyShowLiked, hideDisliked);
    } catch (e) {
      console.error("update dislike failed", e);
    }
  };

  const removeFromLiked = async (id: string) => {
    setLikedItems((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      await fetch("/api/talent/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collection: selectedCollection || undefined,
          file_path: id,
          status: "none",
        }),
      });

      // 移除喜欢后，保持当前页不变，刷新主列表（只在只看喜欢模式下会有明显效果）
      const currentPage = searchPage;
      await submitSearch(currentPage, undefined, false, onlyShowLiked, hideDisliked);
    } catch (e) {
      console.error("remove like failed", e);
    }
  };

  const removeFromDisliked = async (id: string) => {
    setDislikedItems((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      await fetch("/api/talent/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collection: selectedCollection || undefined,
          file_path: id,
          status: "none",
        }),
      });

      // 移除不喜欢后，保持当前页不变，刷新主列表（在开启“过滤不喜欢”时，可立即补位）
      const currentPage = searchPage;
      await submitSearch(currentPage, undefined, false, onlyShowLiked, hideDisliked);
    } catch (e) {
      console.error("remove dislike failed", e);
    }
  };

  // Load collection names first
  useEffect(() => {
    const loadCollections = async () => {
      try {
        const r = await fetch('/api/talent/collections');
        const d = await r.json();
        if (d?.success && Array.isArray(d.items)) {
          // 不在左侧列表里展示用于存储点赞的 Talent_Like 集合
          const visible = d.items.filter((c: string) => c !== 'Talent_Like');
          setCollections(visible);
          if (!selectedCollection && visible.length > 0) {
            setSelectedCollection(visible[0]);
          }
        }
      } catch (e) {
        console.error('collections load failed', e);
      }
    };
    loadCollections();
  }, [selectedCollection]);

  // Load repo items when collection changes
  useEffect(() => {
    if (!selectedCollection) return;
    const load = async () => {
      setLoadingRepo(true);
      try {
        const res = await fetch(`/api/talent/resumes?all=true&collection=${encodeURIComponent(selectedCollection)}`);
        const data = await res.json();
        if (data?.success) {
          setRepoItems(data.items || []);
        } else {
          console.error("Failed to load resumes", data);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingRepo(false);
      }
    };
    load();
  }, [selectedCollection]);

  // Load facets when collection changes
  useEffect(() => {
    if (!selectedCollection) return;
    const loadFacets = async () => {
      try {
        const r = await fetch(`/api/talent/facets?collection=${encodeURIComponent(selectedCollection)}`);
        const d = await r.json();
        if (d?.success) {
          setFacetSchools(Array.isArray(d.schools) ? d.schools.filter(Boolean) : []);
          setFacetMajors(Array.isArray(d.majors) ? d.majors.filter(Boolean) : []);
          setFacetDegreeTiers(Array.isArray(d.degreeTiers) ? d.degreeTiers.filter(Boolean) : []);
        }
      } catch (e) {
        console.error('facets load failed', e);
      }
    };
    loadFacets();
  }, [selectedCollection]);

  // Load liked / disliked records for current collection
  useEffect(() => {
    if (!selectedCollection) return;
    const loadLikes = async () => {
      try {
        const r = await fetch(`/api/talent/like?collection=${encodeURIComponent(selectedCollection)}`);
        const d = await r.json();
        if (d?.success && Array.isArray(d.items)) {
          const nextLiked: Record<string, SearchResultItem> = {};
          const nextDisliked: Record<string, SearchResultItem> = {};
          d.items.forEach((it: any) => {
            const base: SearchResultItem = {
              file_path: it.file_path,
              name: it.name,
              school: it.school,
              degree_tier: it.degree_tier,
              major: it.major,
            };
            if (it.status === "liked") {
              nextLiked[it.file_path] = base;
            } else if (it.status === "disliked") {
              nextDisliked[it.file_path] = base;
            }
          });
          setLikedItems(nextLiked);
          setDislikedItems(nextDisliked);
        }
      } catch (e) {
        console.error("load likes failed", e);
      }
    };
    loadLikes();
  }, [selectedCollection]);

  // Auto search on first enter and when collection changes
  const lastSearchedCollectionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedCollection) return;
    if (lastSearchedCollectionRef.current !== selectedCollection) {
      lastSearchedCollectionRef.current = selectedCollection;
      setSearchPage(1);
      // Fire and forget
      submitSearch();
    }
  }, [selectedCollection, searchPageSize]);

  const repoRows = useMemo(
    () =>
      repoItems.map((it) => ({
        key: it.path,
        fileName: it.fileName,
        school: it.meta?.school ?? "-",
        degree: it.meta?.degree_tier ?? "-",
        major: it.meta?.major ?? "-",
        url: it.url,
      })),
    [repoItems]
  );

  const toggleRepoSelect = (path: string, checked: boolean) => {
    setSelectedSet((prev) => ({ ...prev, [path]: checked }));
  };

  const selectAllRepo = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    repoItems.forEach((i) => (next[i.path] = checked));
    setSelectedSet(next);
  };

  const selectedRepoPaths = useMemo(
    () => Object.keys(selectedSet).filter((k) => selectedSet[k]),
    [selectedSet]
  );

  const hasSelectedSearch = useMemo(
    () => Object.keys(searchSelectedSet).some((k) => searchSelectedSet[k]),
    [searchSelectedSet]
  );

  const handlePreviewRepo = async (path: string, url?: string) => {
    try {
      const previewUrl = `/api/talent/file-stream?path=${encodeURIComponent(path)}${
        selectedCollection ? `&collection=${encodeURIComponent(selectedCollection)}` : ''
      }`;
      setSelectedPath(path);
      setSelectedUrl(previewUrl);
      setPreviewScale(1);
      setPreviewOpen(true);
    } catch (e) {
      console.error("preview failed", e);
    }
  };

  const handleDownload = async (path: string, url?: string) => {
    try {
      const proxyUrl = `/api/talent/file-stream?download=1&path=${encodeURIComponent(path)}${
        selectedCollection ? `&collection=${encodeURIComponent(selectedCollection)}` : ''
      }`;
      const res = await fetch(proxyUrl);
      if (!res.ok) return;
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      const baseName = path.split('/')?.pop() || 'resume.pdf';
      a.download = baseName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      console.error("download failed", e);
    }
  };

  // Search
  const submitSearch = async (
    pageOverride?: number,
    overrides?: {
      keyword?: string;
      schools?: string[];
      majors?: string[];
      degreeTiers?: string[];
      specialty?: string;
    },
    preserveSelection: boolean = false,
    onlyLikedOverride?: boolean,
    excludeDislikedOverride?: boolean,
  ) => {
    setLoadingSearch(true);
    try {
      const usedKeyword = overrides?.keyword ?? keyword;
      const usedSchools = overrides?.schools ?? selectedSchools;
      const usedMajors = overrides?.majors ?? selectedMajors;
      const usedDegreeTiers = overrides?.degreeTiers ?? selectedDegreeTiers;
      const usedSpecialty = overrides?.specialty ?? selectedSpecialty;
      const usedOnlyLiked =
        typeof onlyLikedOverride === 'boolean' ? onlyLikedOverride : onlyShowLiked;
      const usedExcludeDisliked =
        typeof excludeDislikedOverride === 'boolean'
          ? excludeDislikedOverride
          : hideDisliked;

      const body: any = {
        page: typeof pageOverride === 'number' ? pageOverride : searchPage,
        pageSize: searchPageSize,
      };
      if (usedKeyword) body.keyword = usedKeyword;
      if (usedSchools.length) body.schools = usedSchools;
      if (usedMajors.length) body.majors = usedMajors;
      if (usedDegreeTiers.length) body.degreeTiers = usedDegreeTiers;
      // 已移除 985/211 条件
      // 专业（单选）与major_match挂钩：有限制->1；无限制->不加任何限制
      if (usedSpecialty !== "") {
        body.requireMajorMatch = 1;
      }

      // 把当前喜欢/不喜欢过滤状态也传给后端，让后端直接排除不喜欢或只返回喜欢
      body.onlyLiked = usedOnlyLiked;
      body.excludeDisliked = usedExcludeDisliked;

      const res = await fetch("/api/talent/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, collection: selectedCollection || undefined }),
      });
      const data = await res.json();
      if (data?.success) {
        setSearchItems(data.items || []);
        if (typeof data.total === 'number') setSearchTotal(data.total);
        // 新搜索（筛选条件/关键字变化）时清空勾选；翻页时可选择保留
        if (!preserveSelection) {
          setSearchSelectedSet({});
        }
      } else {
        console.error("search failed", data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingSearch(false);
    }
  };

  const toggleSearchSelect = (
    filePath: string | undefined,
    checked: boolean
  ) => {
    if (!filePath) return;
    setSearchSelectedSet((prev) => ({ ...prev, [filePath]: checked }));
  };

  const selectAllSearch = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    // 只对当前页、当前过滤结果生效
    filteredSearchItems.forEach((i) => {
      const fp = i.file_path;
      if (fp) next[fp] = checked;
    });
    setSearchSelectedSet(next);
  };

  // 选择当前筛选条件下的全部（跨页）
  const selectAllFilteredSearch = async () => {
    const body: any = {
      page: 1,
      pageSize: Math.max(searchTotal, searchPageSize),
    };
    if (keyword) body.keyword = keyword;
    if (selectedSchools.length) body.schools = selectedSchools;
    if (selectedMajors.length) body.majors = selectedMajors;
    if (selectedDegreeTiers.length) body.degreeTiers = selectedDegreeTiers;
    if (selectedSpecialty !== "") {
      body.requireMajorMatch = 1;
    }

    try {
      const res = await fetch("/api/talent/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, collection: selectedCollection || undefined }),
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.items)) {
        const next: Record<string, boolean> = {};
        data.items.forEach((i: any) => {
          const fp = i.file_path;
          if (!fp) return;

          // 根据当前喜欢/不喜欢过滤规则再过滤一遍，避免误选
          const id = getItemId(i);
          const isLiked = !!likedItems[id];
          const isDisliked = !!dislikedItems[id];

          if (onlyShowLiked && !isLiked) return;
          if (hideDisliked && isDisliked) return;

          next[fp] = true;
        });
        setSearchSelectedSet(next);
      } else {
        console.error("selectAllFilteredSearch failed", data);
      }
    } catch (e) {
      console.error("selectAllFilteredSearch error", e);
    }
  };

  const previewSearchItem = async (filePath?: string) => {
    if (!filePath) return;
    try {
      const proxyUrl = `/api/talent/file-stream?path=${encodeURIComponent(filePath)}${
        selectedCollection ? `&collection=${encodeURIComponent(selectedCollection)}` : ''
      }`;
      setSelectedPath(filePath);
      setSelectedUrl(proxyUrl);
      setPreviewScale(1);
      setPreviewOpen(true);
    } catch (e) {
      console.error(e);
    }
  };

  const downloadSearchItem = async (filePath?: string) => {
    if (!filePath) return;
    try {
      const proxyUrl = `/api/talent/file-stream?download=1&path=${encodeURIComponent(filePath)}${
        selectedCollection ? `&collection=${encodeURIComponent(selectedCollection)}` : ''
      }`;
      const res = await fetch(proxyUrl);
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const baseName = (filePath.split('/')?.pop() || 'resume.pdf');
      a.download = baseName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
    }
  };

  const handleBatchDownload = async () => {
    // 先从选中集合中过滤出当前仍满足喜欢/不喜欢规则的路径
    const selectedPaths = Object.keys(searchSelectedSet)
      .filter((k) => searchSelectedSet[k])
      .filter((k) => {
        const isLiked = !!likedItems[k];
        const isDisliked = !!dislikedItems[k];

        if (onlyShowLiked && !isLiked) return false;
        if (hideDisliked && isDisliked) return false;
        return true;
      });
    if (!selectedPaths.length) return;
    try {
      const res = await fetch('/api/talent/batch-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paths: selectedPaths,
          collection: selectedCollection || undefined,
        }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = '简历打包.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('batch download failed', e);
    }
  };

  return (
    <div className="cloud-disk dark-bg-white flex flex-col w-full h-dvh min-h-0 overflow-hidden p-6">
      {/* Header: title on top, search + actions below */}
      <div className="flex-shrink-0 pb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark-text-gray-900 pb-2">
          识人有道，伯乐在此
        </h1>
        <div className="mt-3 flex items-center gap-2 w-full">
          <Button
            variant={showFilters ? 'default' : 'outline'}
            className="h-10 px-4 text-xs"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-controls="filters-panel"
          >
            筛选
          </Button>
          <Input
            className="flex-1 h-10 text-base mr-2"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="综合搜索：姓名 / 学校 / 专业 ..."
            onKeyDown={(e) => {
              if (e.key === "Enter") submitSearch();
            }}
          />
          <Button
            className="h-10 px-5 text-xs"
            onClick={() => { setSearchPage(1); submitSearch(1); }}
            disabled={loadingSearch}
          >
            {loadingSearch ? "检索中..." : "搜索"}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const nextKeyword = "";
              setKeyword(nextKeyword);
              const nextPage = 1;
              setSearchPage(nextPage);
              submitSearch(nextPage, { keyword: nextKeyword });
            }}
            className="h-10 px-5 text-xs"
          >
            清空
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const nextSchools: string[] = [];
              const nextMajors: string[] = [];
              const nextDegreeTiers: string[] = [];
              const nextSpecialty = SPECIALTY_OPTION;
              setSelectedSchools(nextSchools);
              setSelectedMajors(nextMajors);
              setSelectedDegreeTiers(nextDegreeTiers);
              // 只改外层的专业默认值，弹窗内部保持原样由下次打开时再看到
              setSelectedSpecialty(nextSpecialty);
              const nextPage = 1;
              setSearchPage(nextPage);
              submitSearch(nextPage, {
                schools: nextSchools,
                majors: nextMajors,
                degreeTiers: nextDegreeTiers,
                specialty: nextSpecialty,
              });
            }}
            className="h-10 px-5 text-xs"
          >
            清除筛选
          </Button>
          {/* <Button
            variant={showAnalysis ? "default" : "secondary"}
            onClick={() => setShowAnalysis((v) => !v)}
            className="h-10 px-5 text-xs"
          >
            智能分析
          </Button> */}
        </div>
        {/* Selected filter chips (显示已选) */}
        <div className="mt-2 min-h-[20px]" id="filters-panel">
          <div className="flex flex-wrap gap-2 text-xs">
            {selectedSchools.map((s) => (
              <span key={s} className="px-2 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">学校：{s}</span>
            ))}
            {selectedMajors.map((m) => (
              <span key={m} className="px-2 py-1 rounded-full bg-green-50 text-green-700 border border-green-200">需求岗位：{m}</span>
            ))}
            {selectedDegreeTiers.map((d) => (
              <span key={d} className="px-2 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200">学历：{d}</span>
            ))}
            {selectedSpecialty && (
              <span className="px-2 py-1 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-200">专业：已限制</span>
            )}
            {!selectedSchools.length && !selectedMajors.length && !selectedDegreeTiers.length && !selectedSpecialty && (
              <span className="text-gray-400">未选择任何筛选条件</span>
            )}
          </div>
        </div>
      </div>

      {/* Drawer for Filters */}
      <Drawer open={showFilters} onOpenChange={setShowFilters}>
        <DrawerContent className="max-h-[85vh]">
          <DrawerHeader>
            <DrawerTitle>筛选条件</DrawerTitle>
          </DrawerHeader>
          <div className="px-4 pb-4 overflow-auto">
            <div className="py-4">
              {/* 学校（组竖排，内部横向换行） */}
              <div className="">
                <label className="block text-xs text-gray-500 mb-1">学校（可多选）</label>
                <div className="w-full border rounded-md p-2 h-auto max-h-56 overflow-auto text-sm">
                  <div className="flex flex-wrap gap-2">
                    {schoolsOptions.map((s) => {
                      const checked = selectedSchools.includes(s);
                      return (
                        <label
                          key={s}
                          className={`inline-flex items-center gap-2 px-2 py-1 rounded-full border cursor-pointer select-none ${checked ? 'bg-blue-500 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-blue-100 hover:text-blue-700'}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            className="accent-blue-600"
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelectedSchools((prev) =>
                                checked ? Array.from(new Set([...prev, s])) : prev.filter((x) => x !== s)
                              );
                            }}
                          />
                          <span className="truncate" title={s}>{s}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
              {/* 需求岗位（原专业多选） */}
              <div className="">
                <label className="block text-xs text-gray-500 mb-1">需求岗位（可多选）</label>
                <div className="w-full border rounded-md p-2 h-auto max-h-56 overflow-auto text-sm">
                  <div className="flex flex-wrap gap-2">
                    {majorsOptions.map((m) => {
                      const checked = selectedMajors.includes(m);
                      return (
                        <label
                          key={m}
                          className={`inline-flex items-center gap-2 px-2 py-1 rounded-full border cursor-pointer select-none ${checked ? 'bg-blue-500 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-blue-100 hover:text-blue-700'}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            className="accent-blue-600"
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelectedMajors((prev) =>
                                checked ? Array.from(new Set([...prev, m])) : prev.filter((x) => x !== m)
                              );
                            }}
                          />
                          <span className="truncate" title={m}>{m}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
              {/* 学历层级（去掉大专/本科） */}
              <div className="">
                <label className="block text-xs text-gray-500 mb-1">学历层级（可多选）</label>
                <div className="w-full border rounded-md p-2 h-auto max-h-56 overflow-auto text-sm">
                  <div className="flex flex-wrap gap-2">
                    {degreeTierOptions.map((d) => {
                      const checked = selectedDegreeTiers.includes(d);
                      return (
                      <label key={d} className={`inline-flex items-center gap-2 px-2 py-1 rounded-full border cursor-pointer select-none ${checked ? 'bg-blue-100 text-blue-800 border-blue-400' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          className="accent-blue-600"
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSelectedDegreeTiers((prev) =>
                              checked ? Array.from(new Set([...prev, d])) : prev.filter((x) => x !== d)
                            );
                          }}
                        />
                        <span className="truncate" title={d}>{d}</span>
                      </label>
                    );})}
                  </div>
                </div>
              </div>
              {/* 专业（新增单选） */}
              <div className="lg:col-span-12">
                <label className="block text-xs text-gray-500 mb-1">专业（单选）</label>
                <div className="w-full border rounded-md p-3 text-sm space-y-2">
                  <label className={`flex items-center gap-2 px-2 py-1 rounded-md border ${selectedSpecialty === SPECIALTY_OPTION ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-gray-700 border-gray-200'}`}>
                    <input
                      type="radio"
                      name="specialty"
                      checked={selectedSpecialty === SPECIALTY_OPTION}
                      onChange={() => setSelectedSpecialty(SPECIALTY_OPTION)}
                    />
                    <span className="leading-snug">{SPECIALTY_OPTION}</span>
                  </label>
                  <label className={`flex items-center gap-2 px-2 py-1 rounded-md border ${selectedSpecialty === "" ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-gray-700 border-gray-200'}`}>
                    <input
                      type="radio"
                      name="specialty"
                      checked={selectedSpecialty === ""}
                      onChange={() => setSelectedSpecialty("")}
                    />
                    <span>无限制</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
          <DrawerFooter className="px-4">
            <div className="flex items-center gap-3">
              <Button size="sm" className="text-xs" onClick={() => { setSearchPage(1); submitSearch(); setShowFilters(false); }} disabled={loadingSearch}>
                {loadingSearch ? "应用中..." : "应用筛选并关闭"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="text-xs"
                onClick={() => {
                  setSelectedSchools([]);
                  setSelectedMajors([]);
                  setSelectedDegreeTiers([]);
                  setSelectedSpecialty(SPECIALTY_OPTION);
                }}
              >
                清除筛选
              </Button>
              <DrawerClose asChild>
                <Button size="sm" variant="ghost" className="text-xs" onClick={() => setShowFilters(false)}>关闭</Button>
              </DrawerClose>
            </div>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Main: Left/Right pure division */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[2fr_1px_8fr] gap-0 px-2">
        {/* Left Column: Collections and Ranking */}
        <div className="min-h-0 flex flex-col gap-3 lg:pr-6">
          {/* Collections */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium">人才库（{collections.length}）</div>
            </div>
            <div className="rounded-md overflow-auto flex-1 min-h-0 mt-2">
              {collections.length === 0 ? (
                <div className="py-6 text-sm text-gray-500">暂无集合</div>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {collections.map((c) => (
                    <li
                      key={c}
                      className={`flex items-center justify-between py-2 px-2 rounded-md cursor-pointer ${selectedCollection === c ? 'bg-gray-100' : 'hover:bg-gray-50'}`}
                      onClick={() => setSelectedCollection(c)}
                      title={c}
                    >
                      <div className="text-sm truncate">{c.replace(/^Talent_/, "人才简历_")}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* 喜欢/不喜欢 区域 */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium">喜欢的人选（{likedList.length}）</div>
              <Button size="sm" variant="ghost" className="text-xs" onClick={() => setShowDislikedDrawer(true)}>
                不喜欢列表（{dislikedList.length}）
              </Button>
            </div>
            <div className="rounded-md flex-1 min-h-0 overflow-auto mt-2 border">
              {likedList.length === 0 ? (
                <div className="py-6 text-sm text-gray-500 text-center">暂无喜欢的候选人</div>
              ) : (
                <div className="p-2 space-y-3">
                  {likedList.map((item) => {
                    const id = getItemId(item);
                    return (
                      <div key={id} className="p-3 rounded-lg border bg-white shadow-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-medium">{item.name || '未命名'}</div>
                            <div className="text-xs text-gray-500 mt-1">
                              {(item.school || '-') + ' · ' + (item.degree_tier || '-')}
                            </div>
                            <div className="text-xs text-gray-400 mt-0.5">{item.major || '-'}</div>
                          </div>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon" variant="ghost" className="h-7 w-7">
                                <MoreHorizontal className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => previewSearchItem(item.file_path)}>
                                预览
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => downloadSearchItem(item.file_path)}>
                                下载
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onClick={() => removeFromLiked(id)}>
                                移除喜欢
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Vertical Divider */}
        <div className="hidden lg:block h-full w-px bg-gray-200 mx-auto" />

        {/* Right Column: Results or Viewer + Analysis */}
        <div className="min-h-0 flex flex-col lg:pl-6">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium">
              检索结果（{filteredSearchItems.length} / {searchTotal}）
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant={onlyShowLiked ? "default" : "outline"}
                size="sm"
                className="text-xs"
                onClick={() => {
                  const next = !onlyShowLiked;
                  setOnlyShowLiked(next);
                  // 切换“只看喜欢”后重新搜索，保证列表补满、计数正确
                  const firstPage = 1;
                  setSearchPage(firstPage);
                  submitSearch(firstPage, undefined, false, next, hideDisliked);
                }}
              >
                只看喜欢
              </Button>
              <Button
                variant={hideDisliked ? "default" : "outline"}
                size="sm"
                className="text-xs"
                onClick={() => {
                  const next = !hideDisliked;
                  setHideDisliked(next);
                  // 切换“过滤不喜欢”后重新搜索，保证列表补满、计数正确
                  const firstPage = 1;
                  setSearchPage(firstPage);
                  submitSearch(firstPage, undefined, false, onlyShowLiked, next);
                }}
              >
                过滤不喜欢
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={() => selectAllSearch(true)}
              >
                全选当页
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={() => selectAllSearch(false)}
              >
                全不选
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={selectAllFilteredSearch}
              >
                全选所有
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-xs"
                disabled={!hasSelectedSearch}
                onClick={handleBatchDownload}
              >
                批量下载
              </Button>
              {/* Pagination Controls */}
              <div className="flex items-center gap-2 ml-2 text-xs text-gray-600">
                {(() => {
                  // 分页总数完全依赖后端返回的 searchTotal（已经包含喜欢/不喜欢过滤）
                  const totalForPaging = searchTotal;
                  const totalPages = Math.max(1, Math.ceil(totalForPaging / searchPageSize));
                  const safePage = Math.min(searchPage, totalPages);
                  return (
                    <>
                      <span>
                        第 {safePage} / {totalPages} 页
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs"
                        disabled={safePage <= 1 || loadingSearch}
                        onClick={() => {
                          const next = Math.max(1, safePage - 1);
                          setSearchPage(next);
                          submitSearch(next, undefined, true);
                        }}
                      >
                        上一页
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs"
                        disabled={safePage >= totalPages || loadingSearch}
                        onClick={() => {
                          const next = safePage + 1;
                          setSearchPage(next);
                          submitSearch(next, undefined, true);
                        }}
                      >
                        下一页
                      </Button>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-auto rounded-md mt-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">选</TableHead>
                  <TableHead>姓名</TableHead>
                  <TableHead>学校</TableHead>
                  <TableHead>学历层级</TableHead>
                  <TableHead>专业</TableHead>
                  <TableHead className="w-56">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loadingSearch ? (
                  <TableRow>
                    <TableCell colSpan={6}>检索中...</TableCell>
                  </TableRow>
                ) : filteredSearchItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6}>暂无结果</TableCell>
                  </TableRow>
                ) : (
                  filteredSearchItems.map((r, idx) => (
                    <TableRow key={(r.file_path || "row") + "-" + idx}>
                      <TableCell>
                        <Checkbox
                          checked={
                            !!(r.file_path && searchSelectedSet[r.file_path])
                          }
                          onCheckedChange={(v) =>
                            toggleSearchSelect(r.file_path, !!v)
                          }
                        />
                      </TableCell>
                      <TableCell
                        className="max-w-[200px] truncate"
                        title={r.name || ""}
                      >
                        {r.name || "-"}
                      </TableCell>
                      <TableCell>{r.school || "-"}</TableCell>
                      <TableCell>{r.degree_tier || "-"}</TableCell>
                      <TableCell>{r.major || "-"}</TableCell>
                      {(() => {
                        const id = getItemId(r);
                        const isLiked = !!likedItems[id];
                        const isDisliked = !!dislikedItems[id];
                        return (
                          <TableCell>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant={isLiked ? "default" : "outline"}
                                className="h-8 w-8 flex items-center justify-center p-0"
                                onClick={() => toggleLike(r)}
                                title={isLiked ? "取消喜欢" : "标记为喜欢"}
                              >
                                <Heart className="w-4 h-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant={isDisliked ? "destructive" : "outline"}
                                className="h-8 w-8 flex items-center justify-center p-0"
                                onClick={() => toggleDislike(r)}
                                title={isDisliked ? "取消不喜欢" : "标记为不喜欢"}
                              >
                                <ThumbsDown className="w-4 h-4" />
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => previewSearchItem(r.file_path)}
                              >
                                预览
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => downloadSearchItem(r.file_path)}
                              >
                                下载
                              </Button>
                            </div>
                          </TableCell>
                        );
                      })()}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPreviewOpen(false);
          }}
          tabIndex={-1}
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-[1px] opacity-100 animate-fadeIn"
            onClick={() => setPreviewOpen(false)}
          />
          {/* Modal */}
          <div className="relative bg-white rounded-xl shadow-2xl w-[94vw] max-w-6xl h-[88vh] flex flex-col overflow-hidden transform animate-scaleIn">
            {/* Toolbar */}
            <div className="flex items-center justify-between px-4 py-3 border-b bg-white/95">
              <div className="min-w-0">
                <div className="text-sm text-gray-500">简历预览</div>
                <div className="text-base font-medium truncate" title={selectedPath || ''}>
                  {selectedPath || '未命名文件'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  onClick={() => setPreviewScale((s) => Math.max(0.8, Number((s - 0.1).toFixed(2))))}
                >
                  缩小
                </Button>
                <div className="px-2 text-xs text-gray-600 w-14 text-center">{Math.round(previewScale * 100)}%</div>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  onClick={() => setPreviewScale((s) => Math.min(1.6, Number((s + 0.1).toFixed(2))))}
                >
                  放大
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  onClick={() => setPreviewScale(1)}
                >
                  100%
                </Button>
                {selectedUrl && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="text-xs"
                    onClick={() => window.open(selectedUrl, '_blank')}
                  >
                    新窗口打开
                  </Button>
                )}
                <Button variant="outline" size="sm" className="text-xs" onClick={() => setPreviewOpen(false)}>
                  关闭
                </Button>
              </div>
            </div>
            {/* Viewer */}
            <div className="flex-1 min-h-0 overflow-auto bg-gray-50">
              <div
                className="w-full h-full flex items-center justify-center p-3"
                style={{ transform: `scale(${previewScale})`, transformOrigin: 'center top' }}
              >
                <PdfViewer url={selectedUrl} className="w-full h-full" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 不喜欢列表 Drawer */}
      <Drawer open={showDislikedDrawer} onOpenChange={setShowDislikedDrawer}>
        <DrawerContent className="max-h-[80vh]">
          <DrawerHeader>
            <DrawerTitle>不喜欢的候选人（{dislikedList.length}）</DrawerTitle>
          </DrawerHeader>
          <div className="px-4 pb-4 overflow-auto">
            {dislikedList.length === 0 ? (
              <div className="py-6 text-sm text-gray-500">暂无不喜欢的候选人</div>
            ) : (
              <div className="divide-y">
                {dislikedList.map((item) => {
                  const id = getItemId(item);
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-4 py-3 first:border-t border-gray-100"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">
                          {item.name || '未命名'}
                        </div>
                        <div className="text-xs text-gray-500 mt-1 truncate">
                          {(item.school || '-') + ' · ' + (item.degree_tier || '-')}
                        </div>
                        <div className="text-xs text-gray-400 mt-0.5 truncate">
                          {item.major || '-'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => previewSearchItem(item.file_path)}
                        >
                          预览
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => downloadSearchItem(item.file_path)}
                        >
                          下载
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => removeFromDisliked(id)}
                        >
                          移除
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <DrawerFooter className="px-4">
            <DrawerClose asChild>
              <Button size="sm" variant="ghost" className="text-xs" onClick={() => setShowDislikedDrawer(false)}>关闭</Button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
