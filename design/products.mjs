// The destination is public navigation only. Authentication keeps its own return URL validation.
export const version='2.0.0';
const records = [
  ['main','ChemVault','主站','chemvault.science',8790,'chemvault-website','Public knowledge and a local workbench'],
  ['docs','Docs','文档','docs.chemvault.science',8791,'faq-troubleshooting','Public guides and reference material'],
  ['files','Files','文件','file.chemvault.science',8792,'files','Sign in for your files. Shared links follow their own access rules.'],
  ['user','User Center','账户中心','user.chemvault.science',8793,'user-center','Sign in to manage your profile and security'],
  ['download','Downloads','下载','download.chemvault.science',8794,'download-center','Public software releases'],
  ['forms','Forms','反馈','forms.chemvault.science',8795,'faq-troubleshooting','Feedback and request tracking'],
  ['lab','Lab','实验记录','lab.chemvault.science',8796,'lab','Laboratory records and analysis tools'],
  ['mail','Mail','邮件','mail.chemvault.science',8797,'mail','Sign in with an eligible mailbox'],
  ['model','Molecule Studio','分子建模','model.chemvault.science',8798,'molecule-studio','Molecular modelling and desktop tools'],
  ['notify','Notifications','通知','notify.chemvault.science',8799,'notifications','Sign in to manage notification delivery'],
  ['zh','中文站','中文站','chemvault-zh.pages.dev',8800,'chemvault-website','Public Chinese-language site']
];
export const products=Object.fromEntries(records.map(([key,label,zh,host,port,manual,access])=>
  [key,{label,zh,origin:'https://'+host,port,availability:'active',help:'/manual/'+manual+'/',access}]));
export const sections=[
  ['Explore','探索',['main','docs','zh']],
  ['Workspaces','工具',['files','lab','model']],
  ['Account & communication','账户与通信',['user','mail','notify']],
  ['Support','支持',['download','forms']]
];
