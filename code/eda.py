import pandas as pd, numpy as np, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt, seaborn as sns
from scipy import stats
sns.set_theme(style='whitegrid')
raw=pd.read_csv('dpwh_flood_control_projects__2_.csv'); df=pd.read_csv('dpwh_flood_control_cleaned.csv')
out={}
# cleaning verification
for k in ['ApprovedBudgetForContract','ContractCost']:
    out['nonnum_'+k]=int(pd.to_numeric(raw[k],errors='coerce').isna().sum())
bad=raw[pd.to_numeric(raw.ApprovedBudgetForContract,errors='coerce').isna()]
out['bad_abc_examples']=bad.ApprovedBudgetForContract.str[:60].head(5).tolist()
out['bad_abc_in_clean']=int(df.ProjectId.isin(bad.ProjectId).sum())
out['raw_dup_pid']=int(raw.ProjectId.duplicated().sum()); out['raw_dup_cid']=int(raw.ContractId.duplicated().sum())
out['clean_dup_pid']=int(df.ProjectId.duplicated().sum()); out['clean_dup_cid']=int(df.ContractId.duplicated().sum())
out['clean_dup_row']=int(df.duplicated().sum())
print(out)
df['Start']=pd.to_datetime(df.StartDate); df['End']=pd.to_datetime(df.ActualCompletionDate)
print('recomputed dur match',(df.ProjectDurationDays==(df.End-df.Start).dt.days).mean(), 'start range',df.Start.min(),df.Start.max(),'end',df.End.max())
print('var match',np.allclose(df.CostVariance,df.ContractCost-df.ApprovedBudgetForContract))
print('FundingYear vs start year mismatch',(df.FundingYear!=df.Start.dt.year).mean())
# outliers IQR
def iqr(s):
    q1,q3=s.quantile([.25,.75]); i=q3-q1; return int(((s<q1-1.5*i)|(s>q3+1.5*i)).sum())
for c in ['ContractCost','ApprovedBudgetForContract','ProjectDurationDays','CostVariancePct']:
    print('IQR out',c,iqr(df[c]), 'log' if c!='CostVariancePct' else '', iqr(np.log(df[c])) if c!='CostVariancePct' else '')
print('dur>730',(df.ProjectDurationDays>730).sum(),'dur>1000',(df.ProjectDurationDays>1000).sum(), 'dur<30',(df.ProjectDurationDays<30).sum())
print(df.ProjectDurationDays.describe(percentiles=[.01,.05,.95,.99]).to_string())
print(df.ContractCost.describe(percentiles=[.01,.95,.99]).to_string())
print('skew',df[['ContractCost','ProjectDurationDays','CostVariancePct']].skew().to_string())
print('skew log',np.log(df[['ContractCost','ProjectDurationDays']]).skew().to_string())
v=df.CostVariancePct
print('status: under',(df.CostVariance<0).mean(),'exact',(df.CostVariance==0).mean(),'over',(df.CostVariance>0).mean())
print('var<-10',(v<-10).sum(),'>5',(v>5).sum(),'<-3',(v<-3).sum(), 'between -3 and 0',((v>=-3)&(v<0)).sum())
print(v.describe(percentiles=[.01,.05,.25,.5,.75,.95,.99]).to_string())
print('Municipality unknown',(df.Municipality=='Unknown').sum())
print('contractor n',df.Contractor.nunique(),'region',df.Region.nunique(),'prov',df.Province.nunique(),'muni',df.Municipality.nunique(),'DEO',df.DistrictEngineeringOffice.nunique(),'types',df.TypeOfWork.nunique())
print(df.MainIsland.value_counts().to_string()); print(df.Region.value_counts().to_string())
print(df.Province.value_counts().head(8).to_string())
print(df.FundingYear.value_counts().sort_index().to_string())
ct=df.Contractor.value_counts(); print(ct.head(10).to_string()); print('1 proj',(ct==1).sum(),'<=2',(ct<=2).sum(), 'median',ct.median())
print('ContractorCount',df.ContractorCount.value_counts().head().to_string(), (df.ContractorCount>1).sum())
cs=df.groupby('Contractor').ContractCost.sum().sort_values(ascending=False); tot=cs.sum()
print('total cost',tot,'top15 share',cs.head(15).sum()/tot,'top10',cs.head(10).sum()/tot,'top1%',cs.head(int(len(cs)*.01)).sum()/tot, 'n for 50%',(cs.cumsum()/tot<.5).sum()+1)
print(cs.head(10).to_string())
rc=df.groupby('Region').ContractCost.sum().sort_values(ascending=False); print((rc/1e9).round(2).to_string())
# group stats
def g(col,minn=1):
    t=df.groupby(col).agg(n=('ProjectId','count'),mean_var=('CostVariancePct','mean'),med_var=('CostVariancePct','median'),std=('CostVariancePct','std'),med_cost=('ContractCost','median'),med_dur=('ProjectDurationDays','median'),exact=('CostVariance',lambda s:(s==0).mean()*100),over=('CostVariance',lambda s:(s>0).mean()*100)).sort_values('n',ascending=False)
    return t[t.n>=minn].round(2)
print(g('TypeOfWork').to_string()); print(g('Region').to_string()); print(g('FundingYear').to_string()); print(g('MainIsland').to_string())
top=ct.head(10).index; print(g('Contractor').loc[top].to_string())
# tests
big=df.TypeOfWork.value_counts(); keep=big[big>=100].index
grp=[df[df.TypeOfWork==t].CostVariancePct for t in keep]; print('KW type var',stats.kruskal(*grp))
grp=[df[df.Region==t].CostVariancePct for t in df.Region.unique()]; print('KW region var',stats.kruskal(*grp))
grp=[df[df.MainIsland==t].CostVariancePct for t in df.MainIsland.unique()]; print('KW island var',stats.kruskal(*grp))
yrs=[2021,2022,2023,2024]; grp=[df[df.FundingYear==y].CostVariancePct for y in yrs]; print('KW year var',stats.kruskal(*grp))
grp=[df[df.TypeOfWork==t].ProjectDurationDays for t in keep]; print('KW type dur',stats.kruskal(*grp))
grp=[df[df.TypeOfWork==t].ContractCost for t in keep]; print('KW type cost',stats.kruskal(*grp))
df['logC']=np.log(df.ContractCost); df['logD']=np.log(df.ProjectDurationDays); df['cpd']=df.ContractCost/df.ProjectDurationDays; df['logCPD']=np.log(df.cpd)
cols=['logC','logD','CostVariancePct','FundingYear','ContractorCount','ProjectLatitude','ProjectLongitude']
print(df[cols].corr(method='spearman').round(3).to_string())
print('pearson raw cost-dur',df[['ContractCost','ProjectDurationDays']].corr().iloc[0,1],'spearman',df[['ContractCost','ProjectDurationDays']].corr('spearman').iloc[0,1])
print('abs var vs logC spearman',stats.spearmanr(df.logC,df.CostVariancePct.abs()))
print('var vs budget',stats.spearmanr(df.ApprovedBudgetForContract,df.CostVariancePct))
print(df.sort_values('CostVariancePct').head(8)[['Region','Province','Contractor','TypeOfWork','ApprovedBudgetForContract','ContractCost','CostVariancePct','ProjectDurationDays']].to_string())
print(df.sort_values('CostVariancePct').tail(3)[['Region','Contractor','CostVariancePct']].to_string())
print(df.sort_values('ProjectDurationDays').tail(5)[['Region','Contractor','TypeOfWork','ContractCost','ProjectDurationDays']].to_string())
ext=df[(v<-10)|(v>5)]; print('extreme',len(ext)); print(ext.Region.value_counts().head(5).to_string()); print(ext.Contractor.value_counts().head(5).to_string())
print('ext share by region %',(ext.Region.value_counts()/df.Region.value_counts()*100).sort_values(ascending=False).round(1).head(5).to_string())
print('nonconst cluster: same contract id counts in clean', (df.ContractId.duplicated(keep=False)).sum())
print('cost per day median by type'); print(df.groupby('TypeOfWork').cpd.median().round(0).loc[keep].to_string())
print('lat range',df.ProjectLatitude.min(),df.ProjectLatitude.max(),df.ProjectLongitude.min(),df.ProjectLongitude.max(), 'outside PH box',((df.ProjectLatitude<4)|(df.ProjectLatitude>22)|(df.ProjectLongitude<116)|(df.ProjectLongitude>127)).sum())
df.to_pickle('df.pkl')
