/* 正在看的课件 R / 论文 P / 题库 QZ，以及“某样东西变了”的通知。
   页面（views/）打开时用 setR / setP / setQZ 放进来，离开时清空；共用功能（features/）只从这里读，不反过来引用页面。
   要让页面重画时用 emit(名字)，页面自己用 on(名字, 怎么画) 登记：
     library  课程、课件或题库变了        notes  讲解变了        strip  页面缩略图上的标记变了        words  单词本变了 */
let R = null, P = null, QZ = null;
const setR = v => (R = v), setP = v => (P = v), setQZ = v => (QZ = v);

const subs = {};
const on = (name, fn) => { (subs[name] = subs[name] || []).push(fn); };
const emit = (name, data) => { (subs[name] || []).forEach(fn => fn(data)); };

export { R, P, QZ, setR, setP, setQZ, on, emit };
