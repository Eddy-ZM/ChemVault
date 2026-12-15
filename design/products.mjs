// The destination is public navigation only. Authentication keeps its own return URL validation.
export const version='2.3.0';
const records = [
  ['main','ChemVault','主站','chemvault.science',8790,'chemvault-website','Public knowledge and a local workbench'],
  ['docs','Docs','文档','docs.chemvault.science',8791,'faq-troubleshooting','Public guides and reference material'],
  ['files','Files','文件','file.chemvault.science',8792,'files','Sign in for your files. Shared links follow their own access rules.'],
  ['user','User Center','账户中心','user.chemvault.science',8793,'user-center','Sign in to manage your profile and security'],
  ['download','Downloads','下载','download.chemvault.science',8794,'download-center','Public software releases'],
  ['forms','Forms','反馈','forms.chemvault.science',8795,'faq-troubleshooting','Feedback and request tracking'],
  ['lab','Lab','实验记录','lab.chemvault.science',8796,'lab','Laboratory records and analysis tools'],
  ['mail','Mail','邮件','mail.chemvault.science',8797,'mail','Sign in with an eligible mailbox'],
  ['model','Molecule Studio','Molecule Studio','model.chemvault.science',8798,'molecule-studio','Draw or open a structure on the web'],
  ['notify','Notifications','通知','notify.chemvault.science',8799,'notifications','Sign in to manage notification delivery'],
  ['zh','中文站','中文站','chemvault-zh.pages.dev',8800,'chemvault-website','Public Chinese-language site']
];
export const products=Object.fromEntries(records.map(([key,label,zh,host,port,manual,access])=>
  [key,{label,zh,origin:'https://'+host,port,availability:'active',help:'/manual/'+manual+'/',access}]));
export const sections=[
  ['Explore','探索',['main','docs','zh']],
  ['Workspaces','工具',['files','lab','model']],
  ['Account & mail','账户与通信',['user','mail','notify']],
  ['Support','支持',['download','forms']]
];
// Short task descriptions for the product switcher, including the difference
// between online files, local models and the two sign-in destinations.
export const productTasks = {
  main: ['Explore models','查条目、测结构'],
  docs: ['Read guides','阅读教程'],
  zh: ['中文检索','查中文条目'],
  files: ['Online files','管理在线文件'],
  lab: ['Lab notebook','记录实验'],
  model: ['Draw and export','绘制与导出结构'],
  user: ['Manage sign-in','管理登录与账户'],
  mail: ['Open a mailbox','进入邮箱'],
  notify: ['Check updates','查看消息和更新'],
  download: ['Get desktop apps','获取桌面应用'],
  forms: ['Ask for help','求助与查询工单']
};

// Task destinations are separate from the site directory. Their file and storage
// boundaries also drive the comparison on the main site and the cross-site checks.
export const molecularTools = {
  workbench: {
    name:'Molecular Workbench', site:'main', path:'/workbench',
    task:'Measure a model and save notes', zh:'从知识条目测量模型、保存笔记',
    input:'Open a record or import V2000 MOL or SDF files up to 2 MiB. Use a 3D structure for measurements.',
    storage:'My Vault keeps your workspaces in this browser profile. Export a .cvault file for another browser.'
  },
  studio: {
    name:products.model.label, site:'model', path:'/molecule/',
    task:'Draw or import a structure', zh:'绘制结构或导入分子文件',
    input:'Open MOL, SDF, XYZ, PDB or CIF coordinates locally (up to 8 MiB). Drawing is local. Generating 3D from SMILES and looking up a name or PDB ID require an online service.',
    storage:'Download the structure before leaving. An export from the drawing editor can contain SMILES or a PNG image.'
  },
  windows: {
    name:'ChemVault Molecular Model', site:'download', path:'/apps/chemvault-molecular-model/',
    task:'Use local engines on Windows', zh:'在 Windows 上使用本机计算引擎',
    input:'Use coordinate files or SMILES in the Windows app. Install and configure any local calculation engines separately.',
    storage:'Desktop projects and calculation history stay on that device. My Molecules is separate from My Vault.'
  }
};
