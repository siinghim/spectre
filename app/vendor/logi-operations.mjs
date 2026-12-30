class Token {
    constructor() {
        // Used to decide whether toString should wrap the output in parentheses
        this.priority = 0;
    }
    toString(priority = this.priority) {
        return "TokenToString";
    }
    toObjectString() {
        return "TokenToObjectString";
    }
    toTex(priority = this.priority) {
        return "TokenToTeX";
    }
    calculate() {
        return 0;
    }
}
class Operation extends Token {
    constructor(...args) {
        super();
        this.args = args;
    }
    push(token) {
        this.args.push(token);
    }
    pop() {
        return this.args.pop();
    }
    getDepth() {
        let max = 0;
        for (let arg of this.args) {
            if (arg instanceof Operation) {
                max = Math.max(max, arg.getDepth());
            }
        }
        return max + 1;
    }
    getWidth() {
        let width = 0;
        for (let arg of this.args) {
            if (arg instanceof Operation) {
                width += arg.getWidth();
            }
            else if (arg instanceof Value) {
                width += 1;
            }
        }
        return width;
    }
}
class Value extends Token {
    constructor() {
        super();
    }
}
class NOT extends Operation {
    constructor(arg) {
        super(arg);
        this.priority = 15;
    }
    // Get the inner token
    getInner() {
        return this.args[0];
    }
    toString(priority = this.priority) {
        return `~${this.args[0].toString(this.priority)}`;
    }
    toObjectString() {
        return `new NOT(${this.args[0].toObjectString()})`;
    }
    toTex(priority = this.priority) {
        return `\\overline{${this.args[0].toTex(this.priority)}}`;
    }
    calculate() {
        return this.args[0].calculate() ? 0 : 1;
    }
}
class AND extends Operation {
    constructor(...args) {
        super(...args);
        this.priority = 8;
    }
    toString(priority = this.priority) {
        if (priority > this.priority) {
            return `( ${this.args.map(arg => arg.toString(this.priority)).join(' * ')} )`;
        }
        else {
            return this.args.map(arg => arg.toString(this.priority)).join(' * ');
        }
    }
    toObjectString() {
        return `new AND(${this.args.map(arg => arg.toObjectString()).join(', ')})`;
    }
    toTex(priority = this.priority) {
        if (priority > this.priority) {
            return `( ${this.args.map(arg => arg.toTex(this.priority)).join(' \\cdot ')} )`;
        }
        else {
            return this.args.map(arg => arg.toTex(this.priority)).join(' \\cdot ');
        }
    }
    calculate() {
        let result = 1;
        for (let arg of this.args) {
            result = result & arg.calculate();
        }
        return result;
    }
}
class OR extends Operation {
    constructor(...args) {
        super(...args);
        this.priority = 6;
    }
    toString(priority = this.priority) {
        if (priority > this.priority) {
            return `( ${this.args.map(arg => arg.toString(this.priority)).join(' + ')} )`;
        }
        else {
            return this.args.map(arg => arg.toString(this.priority)).join(' + ');
        }
    }
    toObjectString() {
        return `new OR(${this.args.map(arg => arg.toObjectString()).join(', ')})`;
    }
    toTex(priority = this.priority) {
        if (priority > this.priority) {
            return `( ${this.args.map(arg => arg.toTex(this.priority)).join(' + ')} )`;
        }
        else {
            return this.args.map(arg => arg.toTex(this.priority)).join(' + ');
        }
    }
    calculate() {
        let result = 0;
        for (let arg of this.args) {
            result = result | arg.calculate();
        }
        return result;
    }
}
class XOR extends Operation {
    constructor(...args) {
        super(...args);
        this.priority = 7;
    }
    toString(priority = this.priority) {
        if (priority > this.priority) {
            return `(${this.args.map(arg => arg.toString(this.priority)).join(' ^ ')})`;
        }
        else {
            return this.args.map(arg => arg.toString(this.priority)).join(' ^ ');
        }
    }
    toObjectString() {
        return `new XOR(${this.args.map(arg => arg.toObjectString()).join(', ')})`;
    }
    toTex(priority = this.priority) {
        if (priority > this.priority) {
            return `(${this.args.map(arg => arg.toTex(this.priority)).join(' \\oplus ')})`;
        }
        else {
            return this.args.map(arg => arg.toTex(this.priority)).join(' \\oplus ');
        }
    }
    calculate() {
        let result = 0;
        for (let arg of this.args) {
            result = result ^ arg.calculate();
        }
        return result;
    }
}
class VAR extends Value {
    constructor(name, value = 0) {
        super();
        this.name = name;
        this.value = value;
    }
    toString(priority = this.priority) {
        return this.name;
    }
    toObjectString() {
        return this.name;
    }
    toTex(priority = this.priority) {
        return this.name;
    }
    setValue(value) {
        this.value = value;
    }
    getValue() {
        return this.value;
    }
    calculate() {
        return this.value;
    }
}
class TRUE extends Value {
    constructor() {
        super();
        this.value = 1;
    }
    toString(priority = this.priority) {
        return "1";
    }
    toObjectString() {
        return "new TRUE()";
    }
    toTex(priority = this.priority) {
        return "1";
    }
    calculate() {
        return this.value;
    }
}
class FALSE extends Value {
    constructor() {
        super();
        this.value = 0;
    }
    toString(priority = this.priority) {
        return "0";
    }
    toObjectString() {
        return "new FALSE()";
    }
    toTex(priority = this.priority) {
        return "0";
    }
    calculate() {
        return this.value;
    }
}
export { Token, Operation, Value, NOT, AND, OR, XOR, VAR, TRUE, FALSE };
