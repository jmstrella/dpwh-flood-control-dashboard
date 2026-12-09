import pandas as pd, numpy as np, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt, seaborn as sns
sns.set_theme(style='whitegrid',font_scale=0.95)
df=pd.read_pickle('df.pkl'); F='figures/'
def save(n): plt.tight_layout(); plt.savefig(F+n,dpi=150); plt.close()
short={'Construction of Flood Mitigation Structure':'Flood Mitigation Structure','Construction of Slope Protection Structure':'Slope Protection','Construction of Revetment':'Revetment','Construction of Drainage Structure':'Drainage Structure','Rehabilitation / Major Repair of Flood Control Structure':'Rehab: Flood Control Struct.','Construction of Dike':'Dike','Rehabilitation / Major Repair of Drainage Structure':'Rehab: Drainage Struct.','Construction of Flood Mitigation Facility':'Flood Mitigation Facility'}
df['Type']=df.TypeOfWork.map(short).fillna('Other (10 minor types)')
# 1 cost
fig,ax=plt.subplots(1,2,figsize=(10,3.6))
ax[0].hist(df.ContractCost/1e6,bins=60,color='#2b6cb0'); ax[0].set_xlabel('Contract cost (₱ million)'); ax[0].set_ylabel('Projects'); ax[0].set_title('Raw scale')
ax[1].hist(np.log10(df.ContractCost),bins=60,color='#2c7a7b'); ax[1].set_xlabel('log10 contract cost (₱)'); ax[1].set_title('Log scale')
save('fig01_cost_dist.png')
# 2 duration
fig,ax=plt.subplots(1,2,figsize=(10,3.6))
ax[0].hist(df.ProjectDurationDays,bins=80,color='#2b6cb0'); ax[0].set_xlabel('Duration (days)'); ax[0].set_ylabel('Projects'); ax[0].set_title('Raw scale (max 2,012 days)')
ax[1].hist(np.log10(df.ProjectDurationDays),bins=60,color='#2c7a7b'); ax[1].set_xlabel('log10 duration (days)'); ax[1].set_title('Log scale')
save('fig02_duration_dist.png')
# 3 variance
fig,ax=plt.subplots(1,2,figsize=(10,3.6))
ax[0].hist(df.CostVariancePct,bins=100,color='#c05621'); ax[0].set_yscale('log'); ax[0].set_xlabel('Cost variance (%)'); ax[0].set_ylabel('Projects (log scale)'); ax[0].set_title('Full range')
ax[1].hist(df.CostVariancePct.clip(-10,8),bins=90,color='#c05621'); ax[1].set_xlabel('Cost variance (%, clipped to [-10, 8])'); ax[1].set_title('Zoomed on the bulk')
save('fig03_variance_dist.png')
# 4 type counts
t=df.Type.value_counts(); fig,ax=plt.subplots(figsize=(7.5,3.8)); sns.barplot(x=t.values,y=t.index,color='#2b6cb0',ax=ax); ax.set_xlabel('Projects'); ax.set_ylabel('')
for i,v in enumerate(t.values): ax.text(v+40,i,f'{v:,}',va='center',fontsize=8)
save('fig04_type_counts.png')
# 5 region
r=df.Region.value_counts().rename(lambda s:s.replace('Cordillera Administrative Region','CAR').replace('National Capital Region','NCR'))
fig,ax=plt.subplots(figsize=(7.5,4.6)); sns.barplot(x=r.values,y=r.index,color='#2c7a7b',ax=ax); ax.set_xlabel('Projects'); ax.set_ylabel('')
save('fig05_region_counts.png')
# 6 year
y=df.FundingYear.value_counts().sort_index(); fig,ax=plt.subplots(figsize=(6.5,3.4)); sns.barplot(x=y.index.astype(str),y=y.values,color='#2b6cb0',ax=ax); ax.set_xlabel('Funding year'); ax.set_ylabel('Projects')
for i,v in enumerate(y.values): ax.text(i,v+40,f'{v:,}',ha='center',fontsize=8)
save('fig06_year_counts.png')
# 7 contractors
ct=df.Contractor.value_counts(); top=ct.head(10); lab=[s.split(' (')[0][:34] for s in top.index]
fig,ax=plt.subplots(1,2,figsize=(11,3.8)); sns.barplot(x=top.values,y=lab,color='#6b46c1',ax=ax[0]); ax[0].set_xlabel('Projects'); ax[0].set_title('Top 10 contractors by project count')
vc=ct.value_counts().sort_index().head(10); ax[1].bar(vc.index.astype(str),vc.values,color='#6b46c1'); ax[1].set_xlabel('Projects per contractor'); ax[1].set_ylabel('Contractors'); ax[1].set_title('Most contractors have 1–2 projects')
save('fig07_contractors.png')
# 8 island + JV? skip. Pareto cost
cs=df.groupby('Contractor').ContractCost.sum().sort_values(ascending=False); cum=cs.cumsum()/cs.sum()*100
fig,ax=plt.subplots(figsize=(6.5,3.8)); ax.plot(np.arange(1,len(cs)+1)/len(cs)*100,cum.values,color='#c05621'); ax.plot([0,100],[0,100],'--',color='gray')
ax.set_xlabel('% of contractors (ranked by total contract value)'); ax.set_ylabel('Cumulative % of contract value'); ax.set_title('Contractor concentration (Lorenz-type curve)')
save('fig08_concentration.png')
# 9 corr
cols={'logC':'log cost','logD':'log duration','CostVariancePct':'Cost variance %','FundingYear':'Funding year','ContractorCount':'Contractor count','ProjectLatitude':'Latitude','ProjectLongitude':'Longitude'}
cm=df[list(cols)].rename(columns=cols).corr(method='spearman'); fig,ax=plt.subplots(figsize=(6.5,5)); sns.heatmap(cm,annot=True,fmt='.2f',cmap='RdBu_r',center=0,vmin=-1,vmax=1,ax=ax); ax.set_title('Spearman correlation')
save('fig09_corr.png')
# 10 variance by type boxplot
big=df[df.Type!='Other (10 minor types)']; order=big.groupby('Type').CostVariancePct.median().sort_values().index
fig,ax=plt.subplots(figsize=(8,4.4)); sns.boxplot(data=big,x='CostVariancePct',y='Type',order=order,color='#fbd38d',fliersize=1.5,ax=ax); ax.set_xlim(-30,10); ax.set_xlabel('Cost variance % (axis clipped to [-30, 10])'); ax.set_ylabel('')
save('fig10_variance_by_type.png')
# 11 region var
g=df.groupby('Region').CostVariancePct.agg(['mean','median']).rename(lambda s:s.replace('Cordillera Administrative Region','CAR').replace('National Capital Region','NCR')).sort_values('mean')
fig,ax=plt.subplots(figsize=(7.5,4.6)); ax.barh(g.index,g['mean'],color='#c05621',label='Mean'); ax.scatter(g['median'],g.index,color='k',s=18,zorder=3,label='Median'); ax.set_xlabel('Cost variance (%)'); ax.legend()
save('fig11_variance_by_region.png')
# 12 scatter
s=df.sample(4000,random_state=1); fig,ax=plt.subplots(figsize=(6.5,4.4)); sc=ax.scatter(s.ProjectDurationDays,s.ContractCost/1e6,s=6,alpha=.4,c=s.CostVariancePct.clip(-10,2),cmap='viridis'); ax.set_xscale('log'); ax.set_yscale('log')
ax.set_xlabel('Duration (days, log)'); ax.set_ylabel('Contract cost (₱ million, log)'); plt.colorbar(sc,label='Cost variance % (clipped)'); ax.set_title('Cost vs duration (random 4,000 projects)')
save('fig12_cost_vs_duration.png')
# 13 year variance
yy=df[df.FundingYear.between(2021,2024)]; fig,ax=plt.subplots(1,2,figsize=(10,3.6))
yv=yy.groupby('FundingYear').CostVariancePct.mean(); ax[0].bar(yv.index.astype(str),yv.values,color='#c05621'); ax[0].set_title('Mean cost variance %'); ax[0].set_xlabel('Funding year')
yd=yy.groupby('FundingYear').ProjectDurationDays.median(); ax[1].bar(yd.index.astype(str),yd.values,color='#2b6cb0'); ax[1].set_title('Median duration (days)'); ax[1].set_xlabel('Funding year')
save('fig13_year_trend.png')
# 14 status by region stacked
d=df.assign(S=np.select([df.CostVariance<0,df.CostVariance==0],['Under','Exact'],'Over')); p=pd.crosstab(d.Region,d.S,normalize='index')[['Under','Exact','Over']]*100
p.index=[i.replace('Cordillera Administrative Region','CAR').replace('National Capital Region','NCR') for i in p.index]; p=p.sort_values('Under')
ax=p.plot(kind='barh',stacked=True,figsize=(8,4.8),color=['#2b6cb0','#a0aec0','#c53030']); ax.set_xlabel('% of projects'); ax.legend(title='vs ABC',loc='lower right')
save('fig14_status_by_region.png')
# 15 outliers
e=df[(df.CostVariancePct<-10)|(df.CostVariancePct>5)]; ec=e.Region.value_counts(); fig,ax=plt.subplots(figsize=(7,3.8)); ax.barh([i.replace('Cordillera Administrative Region','CAR').replace('National Capital Region','NCR') for i in ec.index[:8]][::-1],ec.values[:8][::-1],color='#c53030'); ax.set_xlabel('Extreme-variance projects (<-10% or >+5%)')
save('fig15_extreme_by_region.png')
# 16 map-like scatter
fig,ax=plt.subplots(figsize=(4.8,6)); ax.scatter(df.ProjectLongitude,df.ProjectLatitude,s=3,alpha=.35,color='#2b6cb0'); ax.set_xlabel('Longitude'); ax.set_ylabel('Latitude'); ax.set_title('Project coordinates'); ax.set_aspect('equal')
save('fig16_coords.png')
# cpd by type
big=big.assign(cpd=big.ContractCost/big.ProjectDurationDays); order=big.groupby('Type').cpd.median().sort_values().index
fig,ax=plt.subplots(figsize=(8,4.2)); sns.boxplot(data=big,x='cpd',y='Type',order=order,color='#c6f6d5',fliersize=1.5,ax=ax); ax.set_xscale('log'); ax.set_xlabel('Cost per day (₱, log scale)'); ax.set_ylabel('')
save('fig17_cpd_by_type.png')
