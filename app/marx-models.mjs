// Pure calculations shared by MCP and the desktop bundle. Rates are fractions.
export function createMarxModels() {
  function field(input,key) {
    const d=Object.getOwnPropertyDescriptor(input,key)
    if (!d || !('value' in d)) throw new Error('请提供完整数据，不要留空。')
    return d.value
  }
  function fields(input,...keys) {
    if (!input || typeof input!=='object' || Array.isArray(input) || Reflect.ownKeys(input).length!==keys.length) {
      throw new Error('请只提供 '+keys.join('、')+'。')
    }
    return keys.map(key=>field(input,key))
  }
  function amount(v) {
    if (!Number.isFinite(v) || v<0 || (v>0 && v<1e-12) || v>1e12) {
      throw new Error('金额应为非负数，非零数须在 10⁻¹² 至 10¹² 之间。')
    }
    return v
  }
  function vector(row,min,max) {
    if (!Array.isArray(row) || row.length<min || row.length>max ||
        Reflect.ownKeys(row).length!==row.length+1) {
      throw new Error(min===max?'请按 c、v、s 顺序输入三个数。':'请输入 2 至 100 个等权收入值。')
    }
    const values=Array.from({length:row.length},(_,i)=>amount(field(row,i)))
    if (!values.some(v=>v>0)) throw new Error('每组金额合计应大于零。')
    return values
  }
  // Sum decimal amounts before rounding to avoid e.g. a false 0.1 + 0.2 − 0.3 gap.
  function scale(values) {
    const parts=values.map(v=>{
      const [m,e]=v.toExponential().split('e')
      const digits=m.replace('.','')
      return [BigInt(digits),digits.length-1-Number(e)]
    })
    const power=Math.max(0,...parts.map(([,p])=>p))
    return {units:parts.map(([m,p])=>m*10n**BigInt(power-p)),value:n=>Number(n+'e-'+power)}
  }
  function marxRates(input) {
    const [c,v,s]=fields(input,'c','v','s').map(amount)
    if (!v) throw new Error('可变资本 v 须大于零。')
    return {advancedCapital:c+v,newValue:v+s,outputValue:c+v+s,
      surplusRate:s/v,profitRate:s/(c+v)}
  }
  function reproduction(input) {
    const [first,second]=fields(input,'first','second').map(row=>vector(row,3,3))
    const {units:[c1,v1,s1,c2,v2,s2],value}=scale([...first,...second])
    const gap=v1+s1-c2
    return {
      firstExchange:value(v1+s1),secondExchange:value(c2),gap:value(gap),balanced:gap===0n,
      productionGoods:{supply:value(c1+v1+s1),demand:value(c1+c2),gap:value(gap)},
      consumptionGoods:{supply:value(c2+v2+s2),demand:value(v1+s1+v2+s2),gap:value(-gap)}
    }
  }
  function distribution(input) {
    const [row]=fields(input,'incomes')
    const sorted=vector(row,2,100).sort((a,b)=>a-b)
    const {units,value}=scale(sorted)
    const n=units.length,total=units.reduce((a,b)=>a+b,0n)
    let running=0n,weighted=0n
    const lorenz=[[0,0]]
    // Uncorrected, equal-weight Gini for the empirical distribution.
    units.forEach((u,i)=>{
      running+=u
      weighted+=BigInt(2*i+1-n)*u
      lorenz.push([(i+1)/n,Number(running)/Number(total)])
    })
    const mean=value(total)/n
    return {n,total:value(total),mean,lorenz,gini:Number(weighted)/Number(BigInt(n)*total),
      equal:{incomePerPerson:mean,gini:0}}
  }
  function labourValues(input) {
    const [matrix,row]=fields(input,'coefficients','labour')
    const invalid='请提供 2 至 6 部门的非负投入系数方阵和等长直接劳动向量。'
    function array(v,n,read) {
      if (!Array.isArray(v) || v.length!==n || Reflect.ownKeys(v).length!==n+1) throw new Error(invalid)
      return Array.from({length:n},(_,i)=>read(field(v,i)))
    }
    if (!Array.isArray(row) || row.length<2 || row.length>6) throw new Error(invalid)
    const n=row.length
    const direct=array(row,n,amount)
    if (!direct.some(v=>v>0)) throw new Error('至少一个部门须有直接劳动投入。')
    const a=array(matrix,n,r=>array(r,n,amount))
    // Solve (I-A)^T lambda^T = l^T and a second system for unit labour.
    // For nonnegative A a positive z with (I-A)^T z = 1 implies rho(A)<1.
    // Physical coefficients are not cost shares, so columns need not sum to <1.
    const aug=direct.map((l,j)=>a.map((r,i)=>Number(i===j)-r[j]).concat(l,1))
    const unstable='投入系数未满足可生产性要求，或矩阵接近奇异。请降低投入系数后重试。'
    for (let j=0;j<n;j++) {
      const pivot=aug[j][j]
      if (!(pivot>1e-12)) throw new Error(unstable)
      aug[j]=aug[j].map(v=>v/pivot)
      for (let i=0;i<n;i++) if (i!==j) {
        const factor=aug[i][j]
        aug[i]=aug[i].map((v,k)=>v-factor*aug[j][k])
      }
    }
    if (!aug.every(r=>r[n+1]>0 && r[n+1]<1e10 && r[n]>=0 && Number.isFinite(r[n]))) throw new Error(unstable)
    const total=aug.map(r=>r[n])
    const indirect=direct.map((_,j)=>a.reduce((s,r,i)=>s+total[i]*r[j],0))
    const errors=total.map((v,i)=>Math.abs(v-(direct[i]+indirect[i])))
    if (!errors.every((e,i)=>e<=1e-8*Math.max(1,total[i]))) throw new Error(unstable)
    const script=[
      '# MARX | Labour hours per unit. Base R works without packages.',
      'n <- '+n,
      'A <- matrix(c('+a.flat().join(', ')+'), nrow=n, byrow=TRUE)',
      'l <- matrix(c('+direct.join(', ')+'), nrow=1)',
      'L <- solve(diag(n) - A)',
      'lambda <- l %*% L',
      'print(rbind(direct=as.numeric(l), indirect=as.numeric(lambda %*% A), total=as.numeric(lambda)))',
      '# Optional cross-check using clptheory 1.0.0. Only lvalues is used.',
      '# Illustrative gross output supports one unit of net output per sector.',
      '# The auxiliary wage bundle embodies half an hour of labour per hour.',
      '# Neither Q nor b enters the labour-value formula.',
      'if (requireNamespace("clptheory", quietly=TRUE)) {',
      '  Q <- L %*% matrix(1, n, 1)',
      '  b <- matrix(0.5 / sum(lambda), n, 1)',
      '  fit <- clptheory::ppstdint1(A=A, b=b, Q=Q, l_simple=l)',
      '  print(fit$lvalues)',
      '  stopifnot(isTRUE(all.equal(as.numeric(fit$lvalues), as.numeric(lambda))))',
      '}',''
    ].join('\n')
    return {direct,indirect,total,residual:Math.max(...errors),script}
  }
  return {marxRates,reproduction,distribution,labourValues}
}

export const {marxRates,reproduction,distribution,labourValues}=createMarxModels()
