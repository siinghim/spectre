// Both MCP and the browser embed this function. No external process is launched.
// Scripts are built only from validated, copied numerical data and fixed commands.
export function createAdvanced() {
  function field(object,key) {
    const d = Object.getOwnPropertyDescriptor(object,key)
    if (!d || !('value' in d)) throw new Error('请提供完整的数据，不能使用空位。')
    return d.value
  }
  function pair(object,a,b) {
    if (!object || typeof object!=='object' || Array.isArray(object) || Reflect.ownKeys(object).length!==2) {
      throw new Error('请仅提供 '+a+' 和 '+b+'。')
    }
    return [field(object,a),field(object,b)]
  }
  function list(values,min,max,message,check) {
    if (!Array.isArray(values) || values.length<min || values.length>max ||
        Reflect.ownKeys(values).length!==values.length+1) throw new Error(message)
    return Array.from({length:values.length},(_,i)=>check(field(values,i)))
  }
  function numeric(v) {
    if (!Number.isFinite(v) || Math.abs(v)>1e12 || (v!==0 && Math.abs(v)<1e-12)) {
      throw new Error('请使用有限数值，非零数的绝对值须在 10⁻¹² 至 10¹² 之间。')
    }
    return v
  }
  function nonnegative(v) {
    if (numeric(v)<0) throw new Error('投入系数和最终需求应为非负数。')
    return v
  }
  const sum = values=>values.reduce((s,v)=>s+v,0)
  const dot = (x,y)=>sum(x.map((v,i)=>v*y[i]))
  const column = (rows,j)=>rows.map(row=>row[j])

  function mrio(input) {
    const [rawA,rawY]=pair(input,'coefficients','demand')
    const message='投入系数须为 4 × 4，最终需求须为 4 × 2。'
    const matrix = (rows,cols)=>list(rows,4,4,message,row=>list(row,cols,cols,message,nonnegative))
    const a=matrix(rawA,4), y=matrix(rawY,2)
    const rates=a.map((_,j)=>1-sum(column(a,j)))
    if (rates.some(v=>v<=1e-8)) throw new Error('每列投入系数之和须小于 1，且与 1 相差超过 10⁻⁸。')

    // Solve (I − A) X = Y with partial pivoting and both destination columns.
    // Index order for rows and industries is A1, A2, B1, B2.
    const aug=a.map((row,i)=>row.map((v,j)=>Number(i===j)-v).concat(y[i]))
    for (let j=0;j<4;j++) {
      let pivot=j
      for (let i=j+1;i<4;i++) if (Math.abs(aug[i][j])>Math.abs(aug[pivot][j])) pivot=i
      if (Math.abs(aug[pivot][j])<1e-12) throw new Error('投入矩阵接近奇异，请调整系数。')
      const temp=aug[j]
      aug[j]=aug[pivot]
      aug[pivot]=temp
      const denom=aug[j][j]
      aug[j]=aug[j].map(v=>v/denom)
      for (let i=0;i<4;i++) if (i!==j) {
        const multiple=aug[i][j]
        aug[i]=aug[i].map((v,k)=>v-multiple*aug[j][k])
      }
    }
    const output=aug.map(row=>row.slice(4))
    const regions=[0,1]
    const valueAdded=regions.map(r=>regions.map(j=>
      rates[2*r]*output[2*r][j]+rates[2*r+1]*output[2*r+1][j]))
    const finalDemand=regions.map(j=>sum(column(y,j)))
    const foreignShare=finalDemand.map((v,j)=>v===0?null:valueAdded[1-j][j]/v)
    const relativeError=Math.max(...finalDemand.map((v,j)=>
      Math.abs(sum(column(valueAdded,j))-v)/(v || 1)))
    if (!Number.isFinite(relativeError) || relativeError>1e-7) throw new Error('增加值与最终需求不平衡，请调整输入。')
    const script=[
      '# MARX | PyMRIO. Run with Python, numpy and pymrio installed.',
      '# Industry order: A1, A2, B1, B2. Demand destinations: A, B.',
      'import numpy as np',
      'import pymrio',
      'A = np.array('+JSON.stringify(a)+', dtype=float)',
      'Y = np.array('+JSON.stringify(y)+', dtype=float)',
      'X = pymrio.calc_L(A) @ Y',
      'V = ((1 - A.sum(axis=0))[:, None] * X).reshape(2, 2, 2).sum(axis=1)',
      'D = Y.sum(axis=0)',
      'shares = np.divide([V[1,0], V[0,1]], D, out=np.full(2, np.nan), where=D>0)',
      'np.testing.assert_allclose(V.sum(axis=0), D, rtol=1e-7, atol=0)',
      'print("Output by industry and demand destination", X, sep="\\n")',
      'print("Value added by origin and demand destination", V, sep="\\n")',
      'print("Foreign value added shares (A, B)", shares)',
      ''
    ].join('\n')
    return {industryOrder:['A1','A2','B1','B2'],destinationOrder:['A','B'],output,valueAdded,
      finalDemand,foreignShare,relativeError,script}
  }

  function regression(input) {
    const [rawX,rawY]=pair(input,'x','y')
    const message='请提供 3 至 120 对完整的 x 和 y 观测值。'
    const x=list(rawX,3,120,message,numeric), n=x.length
    const y=list(rawY,n,n,message,numeric)
    // Shift first to center accurately even with a large, common offset.
    function center(data) {
      const base=data[0], diff=data.map(v=>v-base)
      const offset=sum(diff)/n
      return {mean:base+offset, dev:diff.map(v=>v-offset)}
    }
    const xc=center(x), yc=center(y)
    const xx=dot(xc.dev,xc.dev), yy=dot(yc.dev,yc.dev)
    if (!xx) throw new Error('x 为常数，无法估计斜率。')
    const slope=dot(xc.dev,yc.dev)/xx
    const intercept=yc.mean-slope*xc.mean
    const residuals=yc.dev.map((v,i)=>v-slope*xc.dev[i])
    const rss=dot(residuals,residuals)
    const rSquared=yy===0?null:Math.max(0,1-rss/yy)
    const residualStdError=Math.sqrt(rss/(n-2))
    const slopeStdError=residualStdError/Math.sqrt(xx)
    const script=[
      '# MARX | gretl. Run in a new session: nulldata replaces the working dataset.',
      '# Model: y = intercept + slope * x + residual. Each row is a paired observation.',
      'nulldata '+n,
      'series x = 0',
      'series y = 0',
      ...x.flatMap((v,i)=>['x['+(i+1)+'] = '+v,'y['+(i+1)+'] = '+y[i]]),
      'ols y 0 x',
      ''
    ].join('\n')
    return {n,intercept,slope,rSquared,residualStdError,slopeStdError,script}
  }
  return {mrio,regression}
}

export const {mrio,regression}=createAdvanced()
