import {DatabaseSync} from 'node:sqlite';
export class LocalD1{
  constructor(){
    this.sqlite=new DatabaseSync(':memory:');
    this.sqlite.exec('PRAGMA foreign_keys = ON');
  }
  prepare(sql){
    const connection=this.sqlite;
    return {
      sql,args:[],bind(...args){this.args=args;return this},
      run(){return connection.prepare(sql).run(...this.args)},
      first(){return connection.prepare(sql).get(...this.args)||null},
      all(){return {results:connection.prepare(sql).all(...this.args)}}
    };
  }
  batch(stmts){
    this.sqlite.exec('BEGIN');
    try {
      const result=stmts.map(s=>s.all());
      this.sqlite.exec('COMMIT');return result;
    }catch(e){this.sqlite.exec('ROLLBACK');throw e}
  }
}

